import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { passwordTokens, sessions, users } from "@/db/schema";
import { AppError, invalid } from "@/lib/errors";
import { rateLimit, clearRateLimit } from "../api";
import { audit, notifyRole } from "../audit";
import { createSession, type Ctx, revokeSessions, sha256 } from "../session";

/** @node-rs/argon2 mặc định Argon2id, m=19456, t=2, p=1 (khuyến nghị OWASP). */
export const hashPassword = (p: string) => hash(p);

export function assertPasswordPolicy(password: string, login: string) {
  if (password.length < 10 || password.length > 200 || !/\p{L}/u.test(password) || !/\d/.test(password) || password.toLowerCase().includes(login.toLowerCase()))
    throw invalid("WEAK_PASSWORD", "Mật khẩu cần tối thiểu 10 ký tự, có cả chữ và số, không chứa tên đăng nhập.");
}

let dummyHash: Promise<string> | undefined;
const badLogin = () => new AppError(401, "INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không đúng.");

export async function login(input: { login: string; password: string }, client: { ip: string | null; userAgent: string | null }) {
  const name = input.login.trim().toLowerCase();
  const key = `login:${sha256(name).slice(0, 24)}`;
  await rateLimit(key, 8, 15 * 60);
  if (client.ip) await rateLimit(`login-ip:${client.ip}`, 100, 15 * 60);
  const db = getDb();
  const [u] = await db.select().from(users).where(eq(users.login, name));
  // Luôn băm để thời gian phản hồi không tiết lộ tài khoản có tồn tại hay không
  const ok = await verify(u?.passwordHash ?? (await (dummyHash ??= hash("khong-ton-tai"))), input.password);
  if (!u || !u.passwordHash || !ok || !u.isActive) throw badLogin();
  await clearRateLimit(key);
  const token = await createSession(db, u.id, client.ip, client.userAgent);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  return { token, forcePasswordChange: u.forcePasswordChange };
}

export async function logout(ctx: Ctx) {
  await getDb().delete(sessions).where(eq(sessions.tokenHash, ctx.user.tokenHash));
}

export async function changePassword(ctx: Ctx, input: { currentPassword: string; newPassword: string }) {
  await rateLimit(`pwd:${ctx.user.id}`, 10, 15 * 60);
  const db = getDb();
  const [u] = await db.select().from(users).where(eq(users.id, ctx.user.id));
  if (!u?.passwordHash || !(await verify(u.passwordHash, input.currentPassword)))
    throw invalid("WRONG_PASSWORD", "Mật khẩu hiện tại không đúng.");
  if (input.currentPassword === input.newPassword) throw invalid("WEAK_PASSWORD", "Mật khẩu mới phải khác mật khẩu hiện tại.");
  assertPasswordPolicy(input.newPassword, u.login);
  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, forcePasswordChange: false, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, u.id));
    await revokeSessions(tx, u.id, ctx.user.tokenHash);
    await audit(tx, ctx, { entity: "user", entityId: u.id, action: "CHANGE_PASSWORD" });
  });
}

/** Không tiết lộ tài khoản có tồn tại; chuyển yêu cầu tới quản trị để cấp liên kết một lần. */
export async function requestReset(loginName: string, ip: string | null) {
  await rateLimit(`reset:${ip ?? "unknown"}`, 5, 3600);
  const db = getDb();
  const [u] = await db.select().from(users).where(and(eq(users.login, loginName.trim().toLowerCase()), eq(users.isActive, true)));
  if (u)
    await notifyRole(db, "SYSTEM_ADMIN", {
      type: "PASSWORD_RESET_REQUEST",
      title: `Yêu cầu đặt lại mật khẩu: ${u.login}`,
      body: "Xác minh danh tính người yêu cầu trước khi cấp liên kết.",
      url: "/admin/users",
      dedupeKey: `reset:${u.id}:${new Date().toISOString().slice(0, 13)}`,
    });
}

export async function resetPassword(token: string, newPassword: string, ip: string | null) {
  await rateLimit(`reset-use:${ip ?? "unknown"}`, 20, 3600);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ t: passwordTokens, u: users })
      .from(passwordTokens)
      .innerJoin(users, eq(users.id, passwordTokens.userId))
      .where(and(eq(passwordTokens.tokenHash, sha256(token)), isNull(passwordTokens.usedAt), gt(passwordTokens.expiresAt, new Date())))
      .for("update");
    if (!row || !row.u.isActive) throw invalid("INVALID_TOKEN", "Liên kết không hợp lệ hoặc đã hết hạn. Liên hệ quản trị để được cấp lại.");
    assertPasswordPolicy(newPassword, row.u.login);
    await tx.update(passwordTokens).set({ usedAt: new Date() }).where(eq(passwordTokens.tokenHash, row.t.tokenHash));
    await tx
      .update(users)
      .set({ passwordHash: await hashPassword(newPassword), forcePasswordChange: false, passwordChangedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, row.u.id));
    await revokeSessions(tx, row.u.id);
    await audit(tx, null, { entity: "user", entityId: row.u.id, action: "RESET_PASSWORD", reason: "Qua liên kết một lần" });
  });
}
