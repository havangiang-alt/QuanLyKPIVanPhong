import { readdirSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { departments, users } from "@/db/schema";
import type { Role } from "@/domain/constants";
import { createSession, sessionCookieName } from "@/server/session";
import { createUser } from "@/server/services/org";

/** Tìm tệp route như Next: ưu tiên đoạn cố định rồi tới [tham số]. */
function resolveRoute(segments: string[]) {
  let dir = path.resolve("src/app/api/v1");
  const params: Record<string, string> = {};
  for (const s of segments) {
    const names = readdirSync(dir);
    const dyn = names.find((n) => n.startsWith("["));
    if (names.includes(s)) dir = path.join(dir, s);
    else if (dyn) {
      params[dyn.slice(1, -1)] = decodeURIComponent(s);
      dir = path.join(dir, dyn);
    } else throw new Error(`Không có route /${segments.join("/")}`);
  }
  return { file: path.join(dir, "route.ts"), params };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
export interface Res {
  status: number;
  body: Json;
  raw: Response;
}

export async function call(token: string | null, method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const u = new URL(`http://localhost:3100/api/v1${url}`);
  const { file, params } = resolveRoute(u.pathname.replace("/api/v1/", "").split("/"));
  const handler = (await import(/* @vite-ignore */ file))[method] as (r: NextRequest, c: { params: Promise<Record<string, string>> }) => Promise<Response>;
  if (!handler) throw new Error(`${method} ${url} không tồn tại`);
  const binary = body instanceof Uint8Array || body instanceof FormData;
  const req = new NextRequest(u, {
    method,
    headers: { ...(token ? { cookie: `${sessionCookieName()}=${token}` } : {}), ...(body && !binary ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : binary ? (body as BodyInit) : JSON.stringify(body),
  });
  const raw = await handler(req, { params: Promise.resolve(params) });
  const isJson = raw.headers.get("content-type")?.includes("json");
  return { status: raw.status, body: isJson ? await raw.clone().json() : null, raw };
}

export class Actor {
  constructor(
    public token: string,
    public userId: string,
    public employeeId?: string,
  ) {}
  get = (url: string) => call(this.token, "GET", url);
  post = (url: string, body: unknown = {}, headers?: Record<string, string>) => call(this.token, "POST", url, body, headers);
  put = (url: string, body: unknown) => call(this.token, "PUT", url, body);
  patch = (url: string, body: unknown) => call(this.token, "PATCH", url, body);
  del = (url: string, body?: unknown) => call(this.token, "DELETE", url, body);
}

/** Dựng lại hiện trạng của một kỳ cũ: quy chế 5 bộ phận đã được duyệt trước khi nâng cấp (ứng dụng không còn cho duyệt mới). */
export const approveLegacyPolicy = (month: string, leaderId: string) =>
  getDb().execute(sql`UPDATE kpi_policies SET approval_state = 'APPROVED', effective_from_month = ${month}, approved_by = ${leaderId}, approved_at = now() WHERE calc_mode = 'LEGACY_5' AND approval_state = 'DRAFT'`);

let seq = 0;
export async function actor(roles: Role[], opt: { depts?: string[]; employeeId?: string; name?: string } = {}) {
  const db = getDb();
  const ds = await db.select().from(departments);
  const u = await createUser(null, {
    login: `user${Date.now().toString(36)}${++seq}`,
    displayName: opt.name ?? `${roles[0]} ${seq}`,
    roles,
    departmentIds: (opt.depts ?? []).map((c) => ds.find((d) => d.code === c)!.id),
    employeeId: opt.employeeId,
  });
  return new Actor(await createSession(db, u.id, null, "test"), u.id, opt.employeeId);
}
export const userCount = () => getDb().$count(users);

/** Thành công hoặc báo rõ lỗi để dễ tìm nguyên nhân. */
export function ok(r: Res): Json {
  if (r.status >= 300) throw new Error(`HTTP ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}
export const code = (r: Res) => `${r.status} ${r.body?.error?.code ?? ""}`.trim();
