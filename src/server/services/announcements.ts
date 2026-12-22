/** Thông báo chung gửi tới mọi tài khoản đang hoạt động. Chỉ Quản trị hệ thống, Lãnh đạo công ty và Trưởng phòng Hành chính được gửi. */
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { auditEvents, notifications, users } from "@/db/schema";
import type { Role } from "@/domain/constants";
import { zText } from "../api";
import { audit, notifyUsers } from "../audit";
import type { Ctx } from "../session";

export const BROADCAST_ROLES: Role[] = ["SYSTEM_ADMIN", "COMPANY_LEADER", "OFFICE_HEAD"];
const PRIORITIES = ["NORMAL", "IMPORTANT", "URGENT"] as const;
const key = (id: string) => `announce:${id}`;

export const zBroadcast = z.object({
  title: zText(3, 200),
  body: zText(3, 4000),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  /** Người nhận phải bấm "Xác nhận đã nắm" */
  requiresConfirm: z.boolean().default(false),
});

export async function sendAnnouncement(ctx: Ctx, input: z.output<typeof zBroadcast>) {
  return getDb().transaction(async (tx) => {
    const id = randomUUID();
    const to = (await tx.select({ id: users.id }).from(users).where(and(eq(users.isActive, true), ne(users.id, ctx.user.id)))).map((r) => r.id);
    await notifyUsers(tx, to, { type: "ANNOUNCEMENT", title: input.title, body: input.body, dedupeKey: key(id), priority: input.priority, requiresConfirm: input.requiresConfirm });
    await audit(tx, ctx, { entity: "announcement", entityId: id, action: "ANNOUNCEMENT_SENT", new: { ...input, recipients: to.length } });
    return { id, recipients: to.length };
  });
}

/** 50 thông báo chung gần nhất, kèm số người đã đọc và đã xác nhận. */
export async function listAnnouncements() {
  const db = getDb();
  const sent = await db
    .select({ id: auditEvents.entityId, by: auditEvents.actorLabel, data: auditEvents.newData, at: auditEvents.createdAt })
    .from(auditEvents)
    .where(and(eq(auditEvents.entityType, "announcement"), eq(auditEvents.action, "ANNOUNCEMENT_SENT")))
    .orderBy(desc(auditEvents.createdAt))
    .limit(50);
  const keys = sent.map((s) => key(s.id!));
  const stats = keys.length
    ? await db
        .select({ k: notifications.dedupeKey, total: count(), read: count(notifications.readAt), confirmed: count(notifications.confirmedAt) })
        .from(notifications)
        .where(inArray(notifications.dedupeKey, keys))
        .groupBy(notifications.dedupeKey)
    : [];
  const of = new Map(stats.map((s) => [s.k, s]));
  return sent.map((s) => {
    const d = s.data as z.output<typeof zBroadcast>;
    const st = of.get(key(s.id!));
    // Nhãn người gửi kèm mã vai trò trong ngoặc, chỉ giữ họ tên.
    return { id: s.id!, sentAt: s.at, sender: s.by?.replace(/\s*\(.*\)$/, "") ?? "", title: d.title, body: d.body, priority: d.priority, requiresConfirm: d.requiresConfirm, recipients: st?.total ?? 0, read: st?.read ?? 0, confirmed: st?.confirmed ?? 0 };
  });
}
