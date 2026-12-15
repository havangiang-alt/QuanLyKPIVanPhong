/**
 * Lớp bọc chung cho mọi REST endpoint: phiên đăng nhập, CSRF, vai trò, kiểm tra đầu vào,
 * Idempotency-Key, định dạng lỗi thống nhất. Phạm vi bộ phận / sở hữu kiểm tra trong service.
 */
import { randomUUID } from "node:crypto";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { idempotencyRecords, rateLimits } from "@/db/schema";
import { MONTH_RE, type Role } from "@/domain/constants";
import { KpiRuleError } from "@/domain/kpi";
import { env } from "@/lib/env";
import { AppError, conflict, forbidden, notFound, unauthorized } from "@/lib/errors";
import { hasRole } from "./authz";
import { type Ctx, loadSession, sessionCookieName, sha256 } from "./session";

export const zMonth = z.string().regex(MONTH_RE, "Tháng phải có dạng YYYY-MM");
export const zDate = z.iso.date("Ngày không hợp lệ");
export const zDateTime = z.iso.datetime({ offset: true, message: "Thời điểm không hợp lệ" });
export const zDecimal = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim().replace(",", "."))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,6})?$/, "Số không hợp lệ"));
export const zText = (min = 1, max = 4000) =>
  z.string().trim().min(min, min > 1 ? `Nhập tối thiểu ${min} ký tự` : "Không được để trống").max(max);
export const zOptText = (max = 4000) =>
  z.string().trim().max(max).nullish().transform((v) => v || null);
export const zPage = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) };

type Params = Record<string, string>;
interface Options<B extends z.ZodType, Q extends z.ZodType> {
  roles?: Role[];
  public?: boolean;
  body?: B;
  query?: Q;
  status?: number;
  /** Cho phép khi tài khoản đang buộc đổi mật khẩu */
  allowForced?: boolean;
}
interface Args<B, Q> {
  req: NextRequest;
  ctx: Ctx;
  body: B;
  query: Q;
  params: Params;
}

const json = (data: unknown, status: number, requestId: string) =>
  Response.json(data ?? { ok: true }, { status, headers: { "X-Request-ID": requestId, "Cache-Control": "no-store" } });

export function clientInfo(req: NextRequest) {
  return {
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) || null,
    userAgent: req.headers.get("user-agent"),
  };
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin === env.appUrl || (URL.canParse(origin) && new URL(origin).host === host)) return;
  } else if (!["cross-site", "same-site"].includes(req.headers.get("sec-fetch-site") ?? "")) return;
  throw forbidden("Yêu cầu không xuất phát từ ứng dụng.", "CSRF_REJECTED");
}

async function readBody(req: NextRequest): Promise<unknown> {
  const raw = await req.text();
  if (!raw) return {};
  if (!req.headers.get("content-type")?.includes("application/json"))
    throw new AppError(400, "INVALID_INPUT", "Nội dung gửi lên phải là JSON.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(400, "INVALID_INPUT", "JSON không hợp lệ.");
  }
}

function parse<T extends z.ZodType>(schema: T | undefined, data: unknown): z.output<T> {
  if (!schema) return undefined as z.output<T>;
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const details = r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  throw new AppError(400, "INVALID_INPUT", details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join("; "), details);
}

const pgCause = (e: unknown): { code?: string; message?: string; constraint?: string } => {
  const c = (e as { cause?: unknown })?.cause ?? e;
  return (c ?? {}) as { code?: string };
};

function toAppError(e: unknown, requestId: string): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof KpiRuleError) return new AppError(422, e.code, e.message);
  const pg = pgCause(e);
  if (pg.code === "23505") return conflict("DUPLICATE", "Dữ liệu bị trùng với bản ghi đã có.", [{ constraint: pg.constraint }]);
  if (pg.code === "23001") return conflict("IMMUTABLE_RECORD", "Dữ liệu lịch sử đã chốt, không được sửa hoặc xóa.");
  if (pg.code === "23514" || pg.code === "22P02" || pg.code === "22003")
    return new AppError(422, pg.message?.startsWith("INVALID_ALLOCATION") ? "INVALID_ALLOCATION" : "RULE_VIOLATION", "Dữ liệu vi phạm quy tắc nghiệp vụ.");
  // Không ghi tham số truy vấn (có thể chứa dữ liệu cá nhân).
  console.error(JSON.stringify({ level: "error", requestId, code: pg.code, message: pg.message?.split("\n")[0], stack: pg.code ? undefined : (e as Error)?.stack }));
  return new AppError(500, "INTERNAL_ERROR", "Hệ thống gặp lỗi. Vui lòng thử lại hoặc báo quản trị kèm mã yêu cầu.");
}

async function withIdempotency(ctx: Ctx, key: string, hash: string, run: () => Promise<Response>): Promise<Response> {
  if (key.length > 180) throw new AppError(400, "INVALID_INPUT", "Idempotency-Key quá dài.");
  const db = getDb();
  const where = and(eq(idempotencyRecords.actorId, ctx.user.id), eq(idempotencyRecords.idempotencyKey, key));
  // Dọn khóa treo do tiến trình dừng giữa chừng
  await db.delete(idempotencyRecords).where(and(where, isNull(idempotencyRecords.responseStatus), lt(idempotencyRecords.createdAt, new Date(Date.now() - 60_000))));
  const inserted = await db
    .insert(idempotencyRecords)
    .values({ actorId: ctx.user.id, idempotencyKey: key, requestHash: hash })
    .onConflictDoNothing()
    .returning();
  if (!inserted.length) {
    const [old] = await db.select().from(idempotencyRecords).where(where);
    if (!old || old.requestHash !== hash) throw conflict("IDEMPOTENCY_CONFLICT", "Idempotency-Key đã dùng cho một yêu cầu khác.");
    if (old.responseStatus == null) throw conflict("REQUEST_IN_PROGRESS", "Yêu cầu đang được xử lý.");
    return json(old.responseBody, old.responseStatus, ctx.requestId);
  }
  try {
    const res = await run();
    await db.update(idempotencyRecords).set({ responseStatus: res.status, responseBody: await res.clone().json() }).where(where);
    return res;
  } catch (e) {
    await db.delete(idempotencyRecords).where(where);
    throw e;
  }
}

export function api<B extends z.ZodType = z.ZodUndefined, Q extends z.ZodType = z.ZodUndefined>(
  opts: Options<B, Q>,
  handler: (a: Args<z.output<B>, z.output<Q>>) => Promise<unknown>,
) {
  return async (req: NextRequest, rc: { params: Promise<Params> }): Promise<Response> => {
    const requestId = `req_${randomUUID().slice(0, 13)}`;
    try {
      const write = req.method !== "GET";
      if (write) assertSameOrigin(req);
      const user = await loadSession(req.cookies.get(sessionCookieName())?.value);
      if (!opts.public) {
        if (!user) throw unauthorized();
        if (user.forcePasswordChange && !opts.allowForced)
          throw forbidden("Anh/chị cần đổi mật khẩu trước khi sử dụng.", "PASSWORD_CHANGE_REQUIRED");
        if (opts.roles && !hasRole(user, ...opts.roles)) throw forbidden();
      }
      const params = (await rc?.params) ?? {};
      for (const [k, v] of Object.entries(params)) if (/id$/i.test(k) && !z.guid().safeParse(v).success) throw notFound();
      const query = parse(opts.query, Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v !== "")));
      const rawBody = write && opts.body ? await readBody(req) : undefined;
      const body = parse(opts.body, rawBody);
      const ctx: Ctx = { user: user as Ctx["user"], requestId, ...clientInfo(req) };

      const run = async () => {
        const result = await handler({ req, ctx, body, query, params });
        return result instanceof Response ? result : json(result, opts.status ?? 200, requestId);
      };
      const key = req.headers.get("idempotency-key");
      return write && key && user
        ? await withIdempotency(ctx, key, sha256(`${req.method} ${req.nextUrl.pathname} ${JSON.stringify(rawBody ?? null)}`), run)
        : await run();
    } catch (e) {
      const err = toAppError(e, requestId);
      return json({ error: { code: err.code, message: err.message, details: err.details, requestId } }, err.status, requestId);
    }
  };
}

/** Giới hạn tần suất lưu trong CSDL nên áp dụng chung cho nhiều tiến trình. */
export async function rateLimit(key: string, max: number, windowSec: number) {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSec * 1000);
  const [row] = await getDb()
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} < now() THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} < now() THEN excluded.reset_at ELSE ${rateLimits.resetAt} END`,
      },
    })
    .returning();
  if (row && row.count > max) throw new AppError(429, "RATE_LIMITED", "Thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.");
}
export const clearRateLimit = (key: string) => getDb().delete(rateLimits).where(eq(rateLimits.key, key));
