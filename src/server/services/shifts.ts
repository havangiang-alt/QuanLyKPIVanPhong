/** Lịch ca, đổi ca, nhật ký trực và bàn giao hai bên. Dữ liệu vận hành: không sinh điểm KPI. */
import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, employees, shiftChanges, shiftHandovers, shiftLogs, shifts, users } from "@/db/schema";
import { addDays, fromVn, vnDate } from "@/domain/time";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { fmtDateTime } from "@/lib/labels";
import { zDate, zDateTime, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers } from "../audit";
import { assertReadDept, canReadDept, managesDept, readableDeptIds } from "../authz";
import type { Ctx } from "../session";

const HOUR = 3_600_000;
const NOBODY = "00000000-0000-0000-0000-000000000000";
export const zSeverity = z.enum(["MINOR", "MAJOR", "CRITICAL"]);
export const zShift = z
  .object({
    departmentId: z.guid(),
    employeeId: z.guid(),
    name: zText(2, 100),
    site: zText(2, 200),
    startAt: zDateTime,
    endAt: zDateTime,
    checklist: z.array(zText(2, 300)).max(30).default([]),
    /** Lặp lại cùng giờ trong N ngày liên tiếp */
    repeatDays: z.coerce.number().int().min(1).max(31).default(1),
  })
  .refine((v) => Date.parse(v.endAt) > Date.parse(v.startAt) && Date.parse(v.endAt) - Date.parse(v.startAt) <= 24 * HOUR, "Giờ kết thúc phải sau giờ bắt đầu và ca không quá 24 giờ");
export const zShiftQuery = z.object({ from: zDate.default(() => vnDate()), to: zDate.optional(), departmentId: z.guid().optional(), mine: z.enum(["1"]).optional() });
export const zShiftChange = z.object({ employeeId: z.guid().optional(), startAt: zDateTime.optional(), endAt: zDateTime.optional(), cancel: z.boolean().default(false), reason: zText(5, 1000), expectedVersion: z.number().int() });
export const zHandover = z.object({ toShiftId: z.guid(), checklist: z.array(z.object({ text: zText(2, 300), ok: z.boolean(), note: zOptText(500) })).max(30), exceptions: zOptText(2000) });
export const zReceive = z.object({ agree: z.boolean(), note: zOptText(2000) });
export const zShiftLog = z.object({ kind: z.enum(["NOTE", "INCIDENT"]), severity: zSeverity.nullish(), content: zText(3, 3000) }).refine((v) => v.kind === "NOTE" || v.severity, "Chọn mức độ sự cố");
export const zResolve = z.object({ resolution: zText(5, 2000) });

function assertPlanner(ctx: Ctx, departmentId: string) {
  if (managesDept(ctx.user, departmentId)) return;
  throw canReadDept(ctx.user, departmentId) ? forbidden("Chỉ Trưởng phòng Hành chính hoặc phụ trách nhóm được xếp ca.") : notFound("Ca trực");
}

/** Báo rõ ca trùng trước khi ghi; ràng buộc trong CSDL vẫn chặn khi hai yêu cầu đến cùng lúc. */
async function assertNoOverlap(conn: Conn, employeeId: string, start: Date, end: Date, selfId?: string) {
  const [hit] = await conn
    .select({ name: shifts.name, startAt: shifts.startAt })
    .from(shifts)
    .where(and(eq(shifts.employeeId, employeeId), eq(shifts.status, "PLANNED"), lt(shifts.startAt, end), sql`${shifts.endAt} > ${start}`, selfId ? sql`${shifts.id} <> ${selfId}` : undefined))
    .limit(1);
  if (hit) throw conflict("SHIFT_OVERLAP", `Người này đã có ca “${hit.name}” bắt đầu ${fmtDateTime(hit.startAt)}.`);
}

async function staffOf(conn: Conn, employeeId: string, departmentId: string) {
  const [e] = await conn.select().from(employees).where(eq(employees.id, employeeId));
  if (!e || e.departmentId !== departmentId) throw invalid("EMPLOYEE_GROUP_MISMATCH", "Nhân viên không thuộc nhóm này.");
  if (e.employmentStatus !== "ACTIVE") throw invalid("EMPLOYEE_NOT_ACTIVE", `${e.fullName} đang nghỉ hoặc đã ngừng làm việc.`);
  return e;
}

export async function createShifts(ctx: Ctx, input: z.output<typeof zShift>) {
  assertPlanner(ctx, input.departmentId);
  return getDb().transaction(async (tx) => {
    const e = await staffOf(tx, input.employeeId, input.departmentId);
    const { repeatDays, ...rest } = input;
    const rows: (typeof shifts.$inferSelect)[] = [];
    for (let i = 0; i < repeatDays; i++) {
      const startAt = new Date(Date.parse(input.startAt) + i * 24 * HOUR);
      const endAt = new Date(Date.parse(input.endAt) + i * 24 * HOUR);
      await assertNoOverlap(tx, e.id, startAt, endAt);
      rows.push((await tx.insert(shifts).values({ ...rest, startAt, endAt, createdBy: ctx.user.id }).returning())[0]!);
    }
    await audit(tx, ctx, { entity: "shift", entityId: rows[0]!.id, departmentId: input.departmentId, action: "CREATE", new: { employeeCode: e.employeeCode, name: input.name, site: input.site, startAt: input.startAt, count: rows.length } });
    await notifyEmployees(tx, [e.id], { type: "SHIFT", title: `Lịch ca mới: ${input.name}`, body: `${rows.length} ca, từ ${fmtDateTime(rows[0]!.startAt)} tại ${input.site}`, url: "/shifts" });
    return { created: rows.length, ids: rows.map((r) => r.id) };
  });
}

/** Nhân viên thấy lịch ca của cả nhóm mình (để biết người bàn giao) nhưng không có thông tin điểm. */
export async function listShifts(ctx: Ctx, q: z.output<typeof zShiftQuery>) {
  const u = ctx.user;
  const scope = readableDeptIds(u);
  const employee = scope !== null && !scope.length;
  if (q.departmentId && !employee) assertReadDept(u, q.departmentId);
  const to = q.to ?? addDays(q.from, 6);
  if (employee && !u.employeeDepartmentId) return { from: q.from, to, items: [] };
  const rows = await getDb()
    .select({ s: shifts, fullName: employees.fullName, employeeCode: employees.employeeCode, departmentName: departments.name })
    .from(shifts)
    .innerJoin(employees, eq(employees.id, shifts.employeeId))
    .innerJoin(departments, eq(departments.id, shifts.departmentId))
    .where(
      and(
        gte(shifts.endAt, fromVn(q.from)),
        lt(shifts.startAt, fromVn(addDays(to, 1))),
        employee ? eq(shifts.departmentId, u.employeeDepartmentId!) : scope ? inArray(shifts.departmentId, scope) : undefined,
        q.departmentId ? eq(shifts.departmentId, q.departmentId) : undefined,
        q.mine ? eq(shifts.employeeId, u.employeeId ?? NOBODY) : undefined,
      ),
    )
    .orderBy(asc(shifts.startAt), shifts.site)
    .limit(1000);
  const ids = rows.map((r) => r.s.id);
  const hand = ids.length ? await getDb().select().from(shiftHandovers).where(or(inArray(shiftHandovers.fromShiftId, ids), inArray(shiftHandovers.toShiftId, ids))) : [];
  const state = (h?: typeof shiftHandovers.$inferSelect) => (h ? { id: h.id, confirmed: !!h.incomingAt, needsAction: (h.disputed || !!h.exceptions) && !h.resolvedAt } : null);
  return {
    from: q.from,
    to,
    items: rows.map((r) => ({
      ...r.s,
      fullName: r.fullName,
      employeeCode: r.employeeCode,
      departmentName: r.departmentName,
      isMine: r.s.employeeId === u.employeeId,
      handover: state(hand.find((h) => h.fromShiftId === r.s.id)),
      received: state(hand.find((h) => h.toShiftId === r.s.id)),
    })),
  };
}

async function visibleShift(conn: Conn, ctx: Ctx, id: string) {
  const [s] = await conn.select().from(shifts).where(eq(shifts.id, id));
  if (!s || !(canReadDept(ctx.user, s.departmentId) || s.departmentId === ctx.user.employeeDepartmentId)) throw notFound("Ca trực");
  return s;
}
const handoverOf = (shiftId: string) => or(eq(shiftHandovers.fromShiftId, shiftId), eq(shiftHandovers.toShiftId, shiftId));

export async function getShift(ctx: Ctx, id: string) {
  const db = getDb();
  const s = await visibleShift(db, ctx, id);
  const me = ctx.user.employeeId;
  const manager = canReadDept(ctx.user, s.departmentId);
  const mine = s.employeeId === me;
  const [outgoing, incoming, resolver] = [alias(employees, "e_out"), alias(employees, "e_in"), alias(users, "u_res")];
  const handovers = await db
    .select({ h: shiftHandovers, outgoing: outgoing.fullName, incoming: incoming.fullName, resolver: resolver.displayName })
    .from(shiftHandovers)
    .innerJoin(outgoing, eq(outgoing.id, shiftHandovers.outgoingBy))
    .leftJoin(incoming, eq(incoming.id, shiftHandovers.incomingBy))
    .leftJoin(resolver, eq(resolver.id, shiftHandovers.resolvedBy))
    .where(handoverOf(id));
  const [[e], changes, logs, next] = await Promise.all([
    db.select({ fullName: employees.fullName, departmentName: departments.name }).from(employees).innerJoin(departments, eq(departments.id, s.departmentId)).where(eq(employees.id, s.employeeId)),
    manager ? db.select({ c: shiftChanges, by: users.displayName }).from(shiftChanges).innerJoin(users, eq(users.id, shiftChanges.changedBy)).where(eq(shiftChanges.shiftId, id)).orderBy(desc(shiftChanges.createdAt)) : [],
    db.select({ l: shiftLogs, by: users.displayName }).from(shiftLogs).innerJoin(users, eq(users.id, shiftLogs.createdBy)).where(eq(shiftLogs.shiftId, id)).orderBy(asc(shiftLogs.createdAt)),
    // Ca nhận hợp lệ: cùng nhóm, khác người, bắt đầu sau ca này và chưa có biên bản
    mine
      ? db
          .select({ id: shifts.id, name: shifts.name, site: shifts.site, startAt: shifts.startAt, fullName: employees.fullName })
          .from(shifts)
          .innerJoin(employees, eq(employees.id, shifts.employeeId))
          .where(
            and(
              eq(shifts.departmentId, s.departmentId),
              eq(shifts.status, "PLANNED"),
              sql`${shifts.employeeId} <> ${s.employeeId}`,
              sql`${shifts.startAt} > ${s.startAt}`,
              lt(shifts.startAt, new Date(s.endAt.getTime() + 12 * HOUR)),
              sql`NOT EXISTS (SELECT 1 FROM shift_handovers h WHERE h.to_shift_id = ${shifts.id})`,
            ),
          )
          .orderBy(asc(shifts.startAt))
          .limit(10)
      : [],
  ]);
  const full = manager || mine;
  return {
    ...s,
    ...e!,
    isMine: mine,
    canPlan: managesDept(ctx.user, s.departmentId),
    changes: changes.map((c) => ({ ...c.c, changedByName: c.by })),
    logs: full ? logs.map((l) => ({ ...l.l, createdByName: l.by })) : [],
    handovers: full ? handovers.map((x) => ({ ...x.h, outgoingName: x.outgoing, incomingName: x.incoming, resolvedByName: x.resolver })) : [],
    nextShifts: next,
  };
}

export async function changeShift(ctx: Ctx, id: string, input: z.output<typeof zShiftChange>) {
  return getDb().transaction(async (tx) => {
    const [s] = await tx.select().from(shifts).where(eq(shifts.id, id)).for("update");
    if (!s) throw notFound("Ca trực");
    assertPlanner(ctx, s.departmentId);
    if (s.rowVersion !== input.expectedVersion) throw conflict("STALE_VERSION", "Ca đã được người khác cập nhật. Tải lại trang rồi thử lại.");
    if (s.status === "CANCELLED") throw conflict("INVALID_TRANSITION", "Ca đã hủy.");
    if (await tx.$count(shiftHandovers, handoverOf(id))) throw conflict("HANDOVER_EXISTS", "Ca đã có biên bản bàn giao, không đổi được.");
    const next = {
      employeeId: input.employeeId ?? s.employeeId,
      startAt: input.startAt ? new Date(input.startAt) : s.startAt,
      endAt: input.endAt ? new Date(input.endAt) : s.endAt,
      status: input.cancel ? ("CANCELLED" as const) : s.status,
    };
    if (next.endAt <= next.startAt || +next.endAt - +next.startAt > 24 * HOUR) throw invalid("INVALID_DATES", "Giờ kết thúc phải sau giờ bắt đầu và ca không quá 24 giờ.");
    if (!input.cancel) {
      if (next.employeeId === s.employeeId && +next.startAt === +s.startAt && +next.endAt === +s.endAt) throw invalid("NO_CHANGE", "Không có thay đổi nào.");
      if (next.employeeId !== s.employeeId) await staffOf(tx, next.employeeId, s.departmentId);
      await assertNoOverlap(tx, next.employeeId, next.startAt, next.endAt, id);
    }
    await tx.update(shifts).set({ ...next, rowVersion: s.rowVersion + 1 }).where(eq(shifts.id, id));
    const oldData = { employeeId: s.employeeId, startAt: s.startAt, endAt: s.endAt, status: s.status };
    await tx.insert(shiftChanges).values({ shiftId: id, oldData, newData: next, reason: input.reason, changedBy: ctx.user.id });
    await audit(tx, ctx, { entity: "shift", entityId: id, departmentId: s.departmentId, action: input.cancel ? "CANCEL" : "CHANGE", old: oldData, new: next, reason: input.reason });
    await notifyEmployees(tx, [...new Set([s.employeeId, next.employeeId])], { type: "SHIFT", priority: "IMPORTANT", requiresConfirm: true, title: `${input.cancel ? "Hủy ca" : "Đổi ca"}: ${s.name}`, body: input.reason, url: `/shifts/${id}` });
  });
}

/** Người giao ca ký bằng chính tài khoản của mình. */
export async function handOver(ctx: Ctx, fromId: string, input: z.output<typeof zHandover>) {
  return getDb().transaction(async (tx) => {
    const from = await visibleShift(tx, ctx, fromId);
    if (from.employeeId !== ctx.user.employeeId) throw forbidden("Chỉ người trực ca này được bàn giao.", "NOT_SHIFT_OWNER");
    if (from.status !== "PLANNED") throw conflict("INVALID_TRANSITION", "Ca đã hủy.");
    if (from.startAt > new Date()) throw conflict("SHIFT_NOT_STARTED", "Ca chưa bắt đầu nên chưa thể bàn giao.");
    const [to] = await tx.select().from(shifts).where(eq(shifts.id, input.toShiftId)).for("update");
    if (!to || to.departmentId !== from.departmentId || to.status !== "PLANNED" || to.startAt <= from.startAt) throw invalid("INVALID_NEXT_SHIFT", "Ca nhận không hợp lệ: phải cùng nhóm và bắt đầu sau ca giao.");
    if (to.employeeId === from.employeeId) throw invalid("SAME_PERSON", "Người giao và người nhận phải là hai người khác nhau.");
    const missing = from.checklist.filter((t) => !input.checklist.some((c) => c.text === t));
    if (missing.length) throw invalid("CHECKLIST_INCOMPLETE", `Chưa kiểm tra: ${missing.join("; ")}`);
    const bad = input.checklist.filter((c) => !c.ok);
    if (bad.length && !input.exceptions) throw invalid("REASON_REQUIRED", "Có mục không đạt: ghi rõ ngoại lệ khi bàn giao.");
    if (await tx.$count(shiftHandovers, or(eq(shiftHandovers.fromShiftId, fromId), eq(shiftHandovers.toShiftId, to.id)))) throw conflict("HANDOVER_EXISTS", "Một trong hai ca đã có biên bản bàn giao.");
    const [h] = await tx.insert(shiftHandovers).values({ fromShiftId: fromId, toShiftId: to.id, checklist: input.checklist, exceptions: input.exceptions, outgoingBy: from.employeeId }).returning();
    await audit(tx, ctx, { entity: "handover", entityId: h!.id, departmentId: from.departmentId, action: "HAND_OVER", new: { fromShiftId: fromId, toShiftId: to.id, failed: bad.length }, reason: input.exceptions });
    await notifyEmployees(tx, [to.employeeId], { type: "HANDOVER", priority: "IMPORTANT", requiresConfirm: true, title: `Chờ nhận bàn giao ca: ${from.name}`, body: input.exceptions ?? undefined, url: `/shifts/${to.id}` });
    if (input.exceptions) await notifyManagers(tx, from.departmentId, { type: "HANDOVER_EXCEPTION", priority: "IMPORTANT", title: `Bàn giao ca có ngoại lệ: ${from.name}`, body: input.exceptions, url: `/shifts/${fromId}` });
    return { id: h!.id };
  });
}

async function handoverForUpdate(tx: Conn, id: string) {
  await tx.execute(sql`SELECT id FROM shift_handovers WHERE id = ${id} FOR UPDATE`);
  const [r] = await tx.select({ h: shiftHandovers, to: shifts }).from(shiftHandovers).innerJoin(shifts, eq(shifts.id, shiftHandovers.toShiftId)).where(eq(shiftHandovers.id, id));
  if (!r) throw notFound("Biên bản bàn giao");
  return r;
}

/** Người nhận tự xác nhận. Không đồng ý hiện trạng thì chuyển trưởng phòng, không được ghi nhận là hoàn tất. */
export async function receive(ctx: Ctx, handoverId: string, input: z.output<typeof zReceive>) {
  return getDb().transaction(async (tx) => {
    const { h, to } = await handoverForUpdate(tx, handoverId);
    if (!(canReadDept(ctx.user, to.departmentId) || to.departmentId === ctx.user.employeeDepartmentId)) throw notFound("Biên bản bàn giao");
    if (to.employeeId !== ctx.user.employeeId) throw forbidden("Chỉ người trực ca nhận được xác nhận, bằng tài khoản của mình.", "NOT_SHIFT_OWNER");
    if (h.incomingBy) throw conflict("ALREADY_CONFIRMED", "Đã xác nhận nhận ca.");
    if (!input.agree && (input.note?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Ghi rõ điểm chưa đồng ý (tối thiểu 5 ký tự).");
    await tx.update(shiftHandovers).set({ incomingBy: to.employeeId, incomingAt: new Date(), incomingNote: input.note, disputed: !input.agree }).where(eq(shiftHandovers.id, handoverId));
    await audit(tx, ctx, { entity: "handover", entityId: handoverId, departmentId: to.departmentId, action: input.agree ? "RECEIVE" : "DISPUTE", reason: input.note });
    if (!input.agree) await notifyManagers(tx, to.departmentId, { type: "HANDOVER_DISPUTE", priority: "URGENT", requiresConfirm: true, title: `Người nhận ca không đồng ý hiện trạng: ${to.name}`, body: input.note ?? undefined, url: `/shifts/${to.id}` });
  });
}

export async function resolveHandover(ctx: Ctx, handoverId: string, input: z.output<typeof zResolve>) {
  return getDb().transaction(async (tx) => {
    const { h, to } = await handoverForUpdate(tx, handoverId);
    assertPlanner(ctx, to.departmentId);
    if (h.resolvedAt || !(h.disputed || h.exceptions)) throw conflict("INVALID_TRANSITION", "Không có ngoại lệ đang chờ xử lý.");
    await tx.update(shiftHandovers).set({ resolvedBy: ctx.user.id, resolvedAt: new Date(), resolution: input.resolution }).where(eq(shiftHandovers.id, handoverId));
    await audit(tx, ctx, { entity: "handover", entityId: handoverId, departmentId: to.departmentId, action: "RESOLVE", reason: input.resolution });
  });
}

export async function addShiftLog(ctx: Ctx, shiftId: string, input: z.output<typeof zShiftLog>) {
  return getDb().transaction(async (tx) => {
    const s = await visibleShift(tx, ctx, shiftId);
    if (s.employeeId !== ctx.user.employeeId && !managesDept(ctx.user, s.departmentId)) throw forbidden("Chỉ người trực ca hoặc trưởng phòng được ghi nhật ký.", "NOT_SHIFT_OWNER");
    if (s.status !== "PLANNED") throw conflict("INVALID_TRANSITION", "Ca đã hủy.");
    const incident = input.kind === "INCIDENT";
    const [l] = await tx.insert(shiftLogs).values({ shiftId, kind: input.kind, severity: incident ? input.severity : null, content: input.content, createdBy: ctx.user.id }).returning();
    if (incident) {
      const serious = input.severity !== "MINOR";
      await audit(tx, ctx, { entity: "shift_log", entityId: l!.id, departmentId: s.departmentId, action: "INCIDENT", new: { severity: input.severity, content: input.content } });
      await notifyManagers(tx, s.departmentId, { type: "SHIFT_INCIDENT", priority: serious ? "URGENT" : "IMPORTANT", requiresConfirm: serious, title: `Sự cố trong ca ${s.name} tại ${s.site}`, body: input.content.slice(0, 300), url: `/shifts/${shiftId}` });
    }
    return { id: l!.id };
  });
}

export async function resolveShiftLog(ctx: Ctx, logId: string, input: z.output<typeof zResolve>) {
  return getDb().transaction(async (tx) => {
    const [r] = await tx.select({ l: shiftLogs, d: shifts.departmentId }).from(shiftLogs).innerJoin(shifts, eq(shifts.id, shiftLogs.shiftId)).where(eq(shiftLogs.id, logId)).for("update");
    if (!r) throw notFound("Sự cố");
    assertPlanner(ctx, r.d);
    if (r.l.kind !== "INCIDENT" || r.l.resolvedAt) throw conflict("INVALID_TRANSITION", "Sự cố đã xử lý hoặc đây không phải sự cố.");
    await tx.update(shiftLogs).set({ resolvedAt: new Date(), resolvedBy: ctx.user.id, resolution: input.resolution }).where(eq(shiftLogs.id, logId));
    await audit(tx, ctx, { entity: "shift_log", entityId: logId, departmentId: r.d, action: "RESOLVE", reason: input.resolution });
  });
}
