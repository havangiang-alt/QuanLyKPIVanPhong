import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { Conn } from "@/db";
import { auditEvents, notifications, userDepartmentScopes, userRoles, users } from "@/db/schema";
import { vnDate } from "@/domain/time";
import type { Ctx } from "./session";

const maskTail = (v: string) => (v.length <= 3 ? "***" : `${"*".repeat(v.length - 3)}${v.slice(-3)}`);

/** Không ghi mật khẩu/token; che số điện thoại, email, ngày sinh trong nhật ký. */
export function redact(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(redact);
  if (data instanceof Date) return data.toISOString();
  if (!data || typeof data !== "object") return data;
  return Object.fromEntries(
    Object.entries(data).flatMap(([k, v]) => {
      if (/password|token|hash$|objectKey|storageKey/i.test(k)) return [];
      if (v && /^(phone|email|birthDate)$/.test(k)) return [[k, k === "email" ? String(v).replace(/^(.).*(@.*)$/, "$1***$2") : maskTail(String(v))]];
      return [[k, redact(v)]];
    }),
  );
}

export interface AuditInput {
  entity: string;
  entityId?: string | null;
  action: string;
  departmentId?: string | null;
  old?: unknown;
  new?: unknown;
  reason?: string | null;
}

/** ctx null = thao tác hệ thống (CLI/seed). */
export async function audit(conn: Conn, ctx: Ctx | null, e: AuditInput) {
  await conn.insert(auditEvents).values({
    actorId: ctx?.user.id ?? null,
    actorLabel: ctx ? `${ctx.user.displayName} (${ctx.user.roles.join(", ")})` : "Hệ thống",
    entityType: e.entity,
    entityId: e.entityId ?? null,
    departmentId: e.departmentId ?? null,
    action: e.action,
    oldData: e.old === undefined ? null : redact(e.old),
    newData: e.new === undefined ? null : redact(e.new),
    reason: e.reason ?? null,
    requestId: ctx?.requestId ?? null,
    ip: ctx?.ip ?? null,
    userAgent: ctx?.userAgent?.slice(0, 300) ?? null,
  });
}

export interface NotifyInput {
  type: string;
  title: string;
  body?: string;
  url?: string;
  dedupeKey?: string;
  priority?: "NORMAL" | "IMPORTANT" | "URGENT";
  /** Người nhận phải bấm xác nhận đã nắm (việc khẩn, an toàn) */
  requiresConfirm?: boolean;
}

export async function notifyUsers(conn: Conn, userIds: string[], n: NotifyInput) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  await conn
    .insert(notifications)
    .values(ids.map((userId) => ({ userId, type: n.type, title: n.title.slice(0, 300), body: n.body, targetUrl: n.url, dedupeKey: n.dedupeKey, priority: n.priority, requiresConfirm: n.requiresConfirm })))
    .onConflictDoNothing();
}

export async function notifyEmployees(conn: Conn, employeeIds: string[], n: NotifyInput) {
  if (!employeeIds.length) return;
  const rows = await conn.select({ id: users.id }).from(users).where(and(inArray(users.employeeId, employeeIds), eq(users.isActive, true)));
  await notifyUsers(conn, rows.map((r) => r.id), n);
}

export async function notifyManagers(conn: Conn, departmentId: string, n: NotifyInput) {
  const today = vnDate();
  const [heads, managers] = [
    await conn.select({ id: users.id }).from(users).innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, "OFFICE_HEAD"))).where(eq(users.isActive, true)),
    await conn
      .select({ id: users.id })
      .from(users)
      .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, "DEPARTMENT_MANAGER")))
      .innerJoin(userDepartmentScopes, eq(userDepartmentScopes.userId, users.id))
      .where(
        and(
          eq(users.isActive, true),
          eq(userDepartmentScopes.departmentId, departmentId),
          lte(userDepartmentScopes.effectiveFrom, today),
          or(isNull(userDepartmentScopes.effectiveUntil), gte(userDepartmentScopes.effectiveUntil, today)),
        ),
      ),
  ];
  await notifyUsers(conn, [...heads, ...managers].map((r) => r.id), n);
}

export async function notifyRole(conn: Conn, role: "COMPANY_LEADER" | "SYSTEM_ADMIN" | "OFFICE_HEAD" | "ACCOUNTANT", n: NotifyInput) {
  const rows = await conn
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, role)))
    .where(eq(users.isActive, true));
  await notifyUsers(conn, rows.map((r) => r.id), n);
}
