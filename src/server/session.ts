import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, gte, isNull, lte, ne, or } from "drizzle-orm";
import { type Conn, getDb } from "@/db";
import { departments, employees, passwordTokens, sessions, userDepartmentScopes, userRoles, users } from "@/db/schema";
import type { Role } from "@/domain/constants";
import { vnDate } from "@/domain/time";
import { env } from "@/lib/env";

export const sha256 = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");
export const sessionCookieName = () => (env.isDemo ? "kpi_demo_session" : "kpi_session");

export interface SessionUser {
  id: string;
  login: string;
  displayName: string;
  employeeId: string | null;
  employeeDepartmentId: string | null;
  roles: Role[];
  scopes: { id: string; code: string; name: string }[];
  forcePasswordChange: boolean;
  tokenHash: string;
}

export interface Ctx {
  user: SessionUser;
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}

export async function createSession(conn: Conn, userId: string, ip: string | null, userAgent: string | null) {
  const token = randomBytes(32).toString("base64url");
  await conn.insert(sessions).values({
    tokenHash: sha256(token),
    userId,
    ip,
    userAgent: userAgent?.slice(0, 300),
    expiresAt: new Date(Date.now() + env.sessionHours * 3600_000),
  });
  return token;
}

export async function revokeSessions(conn: Conn, userId: string, exceptHash?: string) {
  await conn
    .delete(sessions)
    .where(exceptHash ? and(eq(sessions.userId, userId), ne(sessions.tokenHash, exceptHash)) : eq(sessions.userId, userId));
}

export async function loadSession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const db = getDb();
  const tokenHash = sha256(token);
  const [row] = await db
    .select({ user: users, dept: employees.departmentId })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()), eq(users.isActive, true)));
  return row ? buildUser(row.user, row.dept, tokenHash) : null;
}

/** Dùng cho tác vụ định kỳ: chạy với đúng quyền hiện tại của một tài khoản đang hoạt động. */
export async function loadUserById(id: string): Promise<SessionUser | null> {
  const [row] = await getDb().select({ user: users, dept: employees.departmentId }).from(users).leftJoin(employees, eq(employees.id, users.employeeId)).where(and(eq(users.id, id), eq(users.isActive, true)));
  return row ? buildUser(row.user, row.dept, "") : null;
}

async function buildUser(user: typeof users.$inferSelect, dept: string | null, tokenHash: string): Promise<SessionUser> {
  const db = getDb();
  const row = { user, dept };
  const today = vnDate();
  const roles = await db.select({ r: userRoles.roleKey }).from(userRoles).where(eq(userRoles.userId, row.user.id));
  // Trưởng phòng Hành chính: phạm vi luôn là mọi nhóm đang hoạt động, không cần gán từng nhóm
  const scopes = roles.some((x) => x.r === "OFFICE_HEAD")
    ? await db.select({ id: departments.id, code: departments.code, name: departments.name }).from(departments).where(eq(departments.isActive, true)).orderBy(departments.sortOrder)
    : await db
      .selectDistinct({ id: departments.id, code: departments.code, name: departments.name, o: departments.sortOrder })
      .from(userDepartmentScopes)
      .innerJoin(departments, eq(departments.id, userDepartmentScopes.departmentId))
      .where(
        and(
          eq(userDepartmentScopes.userId, row.user.id),
          lte(userDepartmentScopes.effectiveFrom, today),
          or(isNull(userDepartmentScopes.effectiveUntil), gte(userDepartmentScopes.effectiveUntil, today)),
        ),
      )
      .orderBy(departments.sortOrder);
  return {
    id: row.user.id,
    login: row.user.login,
    displayName: row.user.displayName,
    employeeId: row.user.employeeId,
    employeeDepartmentId: row.dept,
    roles: roles.map((x) => x.r),
    scopes: scopes.map(({ id, code, name }) => ({ id, code, name })),
    forcePasswordChange: row.user.forcePasswordChange,
    tokenHash,
  };
}

/** Liên kết kích hoạt / đặt lại mật khẩu dùng một lần; chỉ lưu bản băm. */
export async function issuePasswordToken(conn: Conn, userId: string, createdBy: string | null, hours = 24) {
  const token = randomBytes(32).toString("base64url");
  // Vô hiệu liên kết cũ chưa dùng
  await conn
    .update(passwordTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordTokens.userId, userId), isNull(passwordTokens.usedAt)));
  const expiresAt = new Date(Date.now() + hours * 3600_000);
  await conn.insert(passwordTokens).values({ tokenHash: sha256(token), userId, createdBy, expiresAt });
  return { url: `${env.appUrl}/activate#token=${token}`, expiresAt };
}

/** Cookie phiên: HttpOnly, SameSite=Lax, Secure khi chạy HTTPS. Token rỗng = xóa cookie. */
export const sessionCookie = (token: string) =>
  `${sessionCookieName()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? env.sessionHours * 3600 : 0}${env.secureCookie ? "; Secure" : ""}`;
