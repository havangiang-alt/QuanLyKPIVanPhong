/** Phương tiện, đặt xe, xuất xe, nhật ký chuyến, an toàn, bảo dưỡng. Chuyến đi không tự sinh điểm KPI. */
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, employees, jobs, users, vehicleBookings, vehicleChecks, vehicleIncidents, vehicles, vehicleServices, workPackages } from "@/db/schema";
import { addDays, fromVn, isoWeekday, isoWeekLabel, vnDate, weekStartOf } from "@/domain/time";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { fmtDate, fmtDateTime } from "@/lib/labels";
import { SAFETY_ITEMS } from "@/lib/vehicle-items";
import { zDate, zDateTime, zDecimal, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers } from "../audit";
import { isLeader, managesDept } from "../authz";
import type { Ctx } from "../session";
import { getSettings } from "./period";
import { createTaskTx, zTask } from "./tasks";

type Vehicle = typeof vehicles.$inferSelect;
const lxOf = async (conn: Conn) => (await conn.select().from(departments).where(eq(departments.code, "LX")))[0];

async function access(conn: Conn, ctx: Ctx) {
  const lx = await lxOf(conn);
  const manage = !!lx && managesDept(ctx.user, lx.id);
  const driver = !!lx && ctx.user.employeeDepartmentId === lx.id;
  return { lx, manage, driver, read: manage || driver || isLeader(ctx.user) };
}
async function assertManage(conn: Conn, ctx: Ctx) {
  const a = await access(conn, ctx);
  if (!a.manage) throw forbidden("Chỉ Trưởng phòng Hành chính hoặc phụ trách nhóm Lái xe được thực hiện.");
  return a.lx!;
}

const zKm = z.coerce.number().int().min(0).max(5_000_000);
export const zVehicle = z.object({
  plate: z.string().trim().toUpperCase().regex(/^[0-9A-Z.\- ]{5,20}$/, "Biển số không hợp lệ"),
  name: zText(2, 150),
  seats: z.coerce.number().int().min(1).max(60),
  odometer: zKm.default(0),
  inspectionUntil: zDate.nullish(),
  insuranceUntil: zDate.nullish(),
  nextServiceDate: zDate.nullish(),
  nextServiceOdo: zKm.nullish(),
});
export const zVehiclePatch = z.object({ name: zText(2, 150).optional(), seats: z.coerce.number().int().min(1).max(60).optional(), inspectionUntil: zDate.nullish(), insuranceUntil: zDate.nullish(), nextServiceDate: zDate.nullish(), nextServiceOdo: zKm.nullish(), isActive: z.boolean().optional(), odometer: zKm.optional(), odometerReason: zOptText(1000) });
export const zBlock = z.object({ blocked: z.boolean(), reason: zText(5, 1000) });
export const zBooking = z
  .object({ vehicleId: z.guid(), tripKind: z.enum(["NORMAL", "SPECIAL"]).default("NORMAL"), purpose: zText(3, 400), destination: zText(2, 300), passengers: z.coerce.number().int().min(1).max(60).nullish(), startAt: zDateTime, endAt: zDateTime })
  .refine((v) => Date.parse(v.endAt) > Date.parse(v.startAt), "Giờ về phải sau giờ đi");
export const zBookingQuery = z.object({ from: zDate.default(() => vnDate()), to: zDate.optional(), vehicleId: z.guid().optional() });
export const zBookingDecide = z.object({ approve: z.boolean(), driverId: z.guid().optional(), tripKind: z.enum(["NORMAL", "SPECIAL"]).optional(), bufferReason: zOptText(1000), note: zOptText(1000) });
export const zDispatch = z.object({ odoStart: zKm, items: z.array(z.object({ text: zText(2, 300), ok: z.boolean(), note: zOptText(500) })).max(30), note: zOptText(1000) });
export const zReturn = z.object({ returnedAt: zDateTime.optional(), odoEnd: zKm, costs: z.array(z.object({ label: zText(2, 100), amount: zDecimal })).max(20).default([]), note: zOptText(2000) });
export const zIncident = z.object({ vehicleId: z.guid(), bookingId: z.guid().nullish(), severity: z.enum(["MINOR", "MAJOR", "CRITICAL"]), description: zText(5, 3000) });
export const zServiceIn = z.object({ kind: z.enum(["MAINTENANCE", "INSPECTION", "INSURANCE", "REPAIR"]), doneDate: zDate, odometer: zKm.nullish(), cost: zDecimal.nullish(), note: zOptText(1000), nextDate: zDate.nullish(), nextOdo: zKm.nullish() });
export const zWeekTask = z.object({
  driverId: z.guid(),
  weekStart: zDate.refine((d) => isoWeekday(d) === 1, "Tuần phải bắt đầu từ thứ Hai"),
  scaleFactor: z.enum(["1", "1.5", "2"]).default("1"),
  scaleReason: zOptText(1000),
  /** Có giá trị = tạo việc LX.02 cho một chuyến đặc biệt */
  bookingId: z.guid().optional(),
});

/** Lý do xe không được xuất bến tại một ngày; rỗng = đủ điều kiện. Thiếu dữ liệu giấy tờ cũng là không đủ điều kiện. */
async function unsafeReasons(conn: Conn, v: Vehicle, day: string) {
  const out: string[] = [];
  if (!v.isActive) out.push("xe đã ngừng sử dụng");
  if (v.blockedReason) out.push(`xe đang tạm ngừng: ${v.blockedReason}`);
  if (!v.inspectionUntil) out.push("chưa khai báo hạn đăng kiểm");
  else if (v.inspectionUntil < day) out.push(`đăng kiểm hết hạn ${fmtDate(v.inspectionUntil)}`);
  if (!v.insuranceUntil) out.push("chưa khai báo hạn bảo hiểm");
  else if (v.insuranceUntil < day) out.push(`bảo hiểm hết hạn ${fmtDate(v.insuranceUntil)}`);
  const n = await conn.$count(vehicleIncidents, and(eq(vehicleIncidents.vehicleId, v.id), isNull(vehicleIncidents.resolvedAt), inArray(vehicleIncidents.severity, ["MAJOR", "CRITICAL"])));
  if (n) out.push(`còn ${n} sự cố nghiêm trọng chưa xử lý xong`);
  return out;
}
const blockedError = (reasons: string[]) => conflict("VEHICLE_BLOCKED", `Xe không đủ điều kiện: ${reasons.join("; ")}.`, reasons.map((reason) => ({ reason })));

/** Nội dung sắp đến hạn hoặc quá hạn trong khoảng cảnh báo */
function dueItems(v: Vehicle, today: string, soon: string) {
  const date = (label: string, d: string | null) => (d && d <= soon ? `${label} ${d < today ? "quá hạn" : "đến hạn"} ${fmtDate(d)}` : null);
  return [
    date("Đăng kiểm", v.inspectionUntil),
    date("Bảo hiểm", v.insuranceUntil),
    date("Bảo dưỡng", v.nextServiceDate),
    v.nextServiceOdo !== null && v.odometer >= v.nextServiceOdo - 500 ? `Bảo dưỡng mốc ${v.nextServiceOdo} km (hiện ${v.odometer} km)` : null,
  ].filter((x): x is string => !!x);
}

/* ---------- Xe ---------- */
export async function listVehicles(ctx: Ctx) {
  const db = getDb();
  const a = await access(db, ctx);
  const [rows, settings] = await Promise.all([db.select().from(vehicles).orderBy(desc(vehicles.isActive), vehicles.plate), getSettings(db)]);
  const today = vnDate();
  const soon = addDays(today, settings.vehicleAlertDays);
  const items = await Promise.all(
    rows.map(async (v) => {
      const reasons = await unsafeReasons(db, v, today);
      // Nhân viên ngoài nhóm chỉ cần biết xe nào đặt được
      return { id: v.id, plate: v.plate, name: v.name, seats: v.seats, isActive: v.isActive, usable: !reasons.length, reasons: a.read ? reasons : [], alerts: a.read ? dueItems(v, today, soon) : [], detail: a.read ? v : null };
    }),
  );
  return { items, canManage: a.manage, isDriver: a.driver, canSeeAll: a.read, bufferMinutes: settings.vehicleBufferMinutes };
}

export async function getVehicle(ctx: Ctx, id: string) {
  const db = getDb();
  const a = await access(db, ctx);
  if (!a.read) throw notFound("Phương tiện");
  const v = (await listVehicles(ctx)).items.find((x) => x.id === id);
  if (!v) throw notFound("Phương tiện");
  const [checks, incidents, services] = await Promise.all([
    db.select({ c: vehicleChecks, by: users.displayName }).from(vehicleChecks).innerJoin(users, eq(users.id, vehicleChecks.checkedBy)).where(eq(vehicleChecks.vehicleId, id)).orderBy(desc(vehicleChecks.createdAt)).limit(50),
    db.select({ i: vehicleIncidents, by: users.displayName }).from(vehicleIncidents).innerJoin(users, eq(users.id, vehicleIncidents.reportedBy)).where(eq(vehicleIncidents.vehicleId, id)).orderBy(desc(vehicleIncidents.createdAt)).limit(100),
    db.select({ s: vehicleServices, by: users.displayName }).from(vehicleServices).innerJoin(users, eq(users.id, vehicleServices.createdBy)).where(eq(vehicleServices.vehicleId, id)).orderBy(desc(vehicleServices.doneDate)).limit(100),
  ]);
  return { ...v, canManage: a.manage, checks: checks.map((x) => ({ ...x.c, byName: x.by })), incidents: incidents.map((x) => ({ ...x.i, byName: x.by })), services: services.map((x) => ({ ...x.s, byName: x.by })) };
}

export async function createVehicle(ctx: Ctx, input: z.output<typeof zVehicle>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const [v] = await tx.insert(vehicles).values(input).returning();
    await audit(tx, ctx, { entity: "vehicle", entityId: v!.id, departmentId: lx.id, action: "CREATE", new: input });
    return { id: v!.id };
  });
}

async function vehicleForUpdate(tx: Conn, id: string) {
  const [v] = await tx.select().from(vehicles).where(eq(vehicles.id, id)).for("update");
  if (!v) throw notFound("Phương tiện");
  return v;
}

export async function updateVehicle(ctx: Ctx, id: string, input: z.output<typeof zVehiclePatch>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const old = await vehicleForUpdate(tx, id);
    const { odometerReason, ...rest } = input;
    const set = { ...rest };
    if (set.odometer === old.odometer) delete set.odometer;
    if (set.odometer !== undefined) {
      // Sửa số km nhập sai: bắt buộc lý do; không sửa khi xe đang trong chuyến để không lệch số km lúc đi/về
      if ((odometerReason?.trim().length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Sửa số km phải ghi lý do (tối thiểu 5 ký tự).");
      const [busy] = await tx.select({ id: vehicleBookings.id }).from(vehicleBookings).where(and(eq(vehicleBookings.vehicleId, id), eq(vehicleBookings.status, "DISPATCHED"))).limit(1);
      if (busy) throw conflict("VEHICLE_ON_TRIP", "Xe đang trong chuyến đi. Kết thúc chuyến rồi mới sửa số km.");
    }
    const keys = (Object.keys(set) as (keyof typeof set)[]).filter((k) => set[k] !== undefined);
    if (!keys.length) throw invalid("NO_CHANGE", "Không có thay đổi nào.");
    await tx.update(vehicles).set(set).where(eq(vehicles.id, id));
    await audit(tx, ctx, { entity: "vehicle", entityId: id, departmentId: lx.id, action: set.odometer !== undefined ? "UPDATE_ODOMETER" : "UPDATE", old: Object.fromEntries(keys.map((k) => [k, old[k]])), new: set, reason: set.odometer !== undefined ? odometerReason : undefined });
  });
}

export async function blockVehicle(ctx: Ctx, id: string, input: z.output<typeof zBlock>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const v = await vehicleForUpdate(tx, id);
    if (!!v.blockedReason === input.blocked) throw conflict("INVALID_TRANSITION", input.blocked ? "Xe đang tạm ngừng." : "Xe đang được sử dụng.");
    await tx.update(vehicles).set(input.blocked ? { blockedReason: input.reason, blockedAt: new Date() } : { blockedReason: null, blockedAt: null }).where(eq(vehicles.id, id));
    await audit(tx, ctx, { entity: "vehicle", entityId: id, departmentId: lx.id, action: input.blocked ? "BLOCK" : "UNBLOCK", old: { blockedReason: v.blockedReason }, reason: input.reason });
  });
}

export async function addService(ctx: Ctx, vehicleId: string, input: z.output<typeof zServiceIn>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const v = await vehicleForUpdate(tx, vehicleId);
    if (["INSPECTION", "INSURANCE"].includes(input.kind) && !input.nextDate) throw invalid("NEXT_DATE_REQUIRED", "Nhập ngày hết hạn mới.");
    const { nextDate, nextOdo, ...row } = input;
    await tx.insert(vehicleServices).values({ ...row, vehicleId, createdBy: ctx.user.id });
    const set: Partial<typeof vehicles.$inferInsert> =
      input.kind === "INSPECTION" ? { inspectionUntil: nextDate } : input.kind === "INSURANCE" ? { insuranceUntil: nextDate } : input.kind === "MAINTENANCE" ? { nextServiceDate: nextDate ?? null, nextServiceOdo: nextOdo ?? null } : {};
    if (input.odometer && input.odometer > v.odometer) set.odometer = input.odometer;
    if (Object.keys(set).length) await tx.update(vehicles).set(set).where(eq(vehicles.id, vehicleId));
    await audit(tx, ctx, { entity: "vehicle", entityId: vehicleId, departmentId: lx.id, action: "SERVICE", new: input });
  });
}

/* ---------- Đặt xe ---------- */
export async function listBookings(ctx: Ctx, q: z.output<typeof zBookingQuery>) {
  const db = getDb();
  const a = await access(db, ctx);
  const to = q.to ?? addDays(q.from, 6);
  const rows = await db
    .select({ b: vehicleBookings, plate: vehicles.plate, vehicleName: vehicles.name, driverName: employees.fullName, requesterName: users.displayName, taskTitle: workPackages.title })
    .from(vehicleBookings)
    .innerJoin(vehicles, eq(vehicles.id, vehicleBookings.vehicleId))
    .innerJoin(users, eq(users.id, vehicleBookings.requestedBy))
    .leftJoin(employees, eq(employees.id, vehicleBookings.driverId))
    .leftJoin(workPackages, eq(workPackages.id, vehicleBookings.workPackageId))
    .where(and(gte(vehicleBookings.endAt, fromVn(q.from)), lt(vehicleBookings.startAt, fromVn(addDays(to, 1))), q.vehicleId ? eq(vehicleBookings.vehicleId, q.vehicleId) : undefined))
    .orderBy(asc(vehicleBookings.startAt))
    .limit(1000);
  const now = new Date();
  const items = rows
    .filter(({ b }) => a.manage || isLeader(ctx.user) || b.requestedBy === ctx.user.id || (b.driverId && b.driverId === ctx.user.employeeId) || ["APPROVED", "DISPATCHED"].includes(b.status))
    .map(({ b, ...r }) => {
      const mine = b.requestedBy === ctx.user.id;
      const isDriver = !!b.driverId && b.driverId === ctx.user.employeeId;
      const full = a.manage || isLeader(ctx.user) || mine || isDriver;
      const base = { id: b.id, vehicleId: b.vehicleId, plate: r.plate, vehicleName: r.vehicleName, startAt: b.startAt, endAt: b.endAt, status: b.status, mine, isDriver, cancellable: canCancelBooking(b, now) };
      // Người khác chỉ thấy xe bận, không thấy mục đích hay chi phí chuyến đi
      return { ...base, detail: full ? { ...b, driverName: r.driverName, requesterName: r.requesterName, taskTitle: a.manage || isDriver ? r.taskTitle : null } : null };
    });
  return { from: q.from, to, items };
}

async function assertNoOverlap(conn: Conn, who: { vehicleId: string } | { driverId: string }, start: Date, end: Date, selfId?: string) {
  const [hit] = await conn
    .select({ startAt: vehicleBookings.startAt, endAt: vehicleBookings.endAt })
    .from(vehicleBookings)
    .where(
      and(
        "vehicleId" in who ? eq(vehicleBookings.vehicleId, who.vehicleId) : eq(vehicleBookings.driverId, who.driverId),
        inArray(vehicleBookings.status, ["APPROVED", "DISPATCHED"]),
        lt(vehicleBookings.startAt, end),
        sql`${vehicleBookings.endAt} > ${start}`,
        selfId ? ne(vehicleBookings.id, selfId) : undefined,
      ),
    )
    .limit(1);
  if (!hit) return;
  const when = `${fmtDateTime(hit.startAt)} đến ${fmtDateTime(hit.endAt)}`;
  throw "vehicleId" in who ? conflict("VEHICLE_OVERLAP", `Xe đã có lịch từ ${when}.`) : conflict("DRIVER_OVERLAP", `Lái xe đã có lịch từ ${when}.`);
}

export async function requestBooking(ctx: Ctx, input: z.output<typeof zBooking>) {
  return getDb().transaction(async (tx) => {
    const a = await access(tx, ctx);
    if (!ctx.user.employeeId && !a.read) throw forbidden();
    const [v] = await tx.select().from(vehicles).where(eq(vehicles.id, input.vehicleId));
    if (!v?.isActive) throw notFound("Phương tiện");
    if (input.passengers && input.passengers > v.seats) throw invalid("TOO_MANY_PASSENGERS", `Xe chỉ có ${v.seats} chỗ.`);
    const [startAt, endAt] = [new Date(input.startAt), new Date(input.endAt)];
    await assertNoOverlap(tx, { vehicleId: v.id }, startAt, endAt);
    const [b] = await tx.insert(vehicleBookings).values({ ...input, startAt, endAt, requestedBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "booking", entityId: b!.id, departmentId: a.lx?.id, action: "REQUEST", new: { plate: v.plate, startAt, endAt, tripKind: input.tripKind } });
    if (a.lx) await notifyManagers(tx, a.lx.id, { type: "BOOKING", title: `Yêu cầu xe ${v.plate}: ${input.destination}`, body: `${fmtDateTime(startAt)} – ${fmtDateTime(endAt)}`, url: "/vehicles" });
    return { id: b!.id, status: b!.status };
  });
}

export async function decideBooking(ctx: Ctx, id: string, input: z.output<typeof zBookingDecide>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const [b] = await tx.select().from(vehicleBookings).where(eq(vehicleBookings.id, id)).for("update");
    if (!b) throw notFound("Lịch xe");
    if (b.status !== "REQUESTED") throw conflict("ALREADY_DECIDED", "Yêu cầu đã được xử lý.");
    const decided = { decidedBy: ctx.user.id, decidedAt: new Date(), decisionNote: input.note };
    if (!input.approve) {
      if ((input.note?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Từ chối phải ghi lý do (tối thiểu 5 ký tự).");
      await tx.update(vehicleBookings).set({ ...decided, status: "REJECTED" }).where(eq(vehicleBookings.id, id));
      await audit(tx, ctx, { entity: "booking", entityId: id, departmentId: lx.id, action: "REJECT", reason: input.note });
      return { status: "REJECTED" };
    }
    if (!input.driverId) throw invalid("DRIVER_REQUIRED", "Chọn lái xe.");
    const [d] = await tx.select().from(employees).where(eq(employees.id, input.driverId));
    if (!d || d.departmentId !== lx.id || d.employmentStatus !== "ACTIVE") throw invalid("INVALID_DRIVER", "Người được chọn không thuộc nhóm Lái xe hoặc đang nghỉ.");
    // Khóa theo xe để hai yêu cầu cùng lúc không cùng vượt qua bước kiểm tra
    const v = await vehicleForUpdate(tx, b.vehicleId);
    const reasons = await unsafeReasons(tx, v, vnDate(b.endAt));
    if (reasons.length) throw blockedError(reasons);
    await assertNoOverlap(tx, { vehicleId: b.vehicleId }, b.startAt, b.endAt, id);
    await assertNoOverlap(tx, { driverId: d.id }, b.startAt, b.endAt, id);
    const { vehicleBufferMinutes: buffer } = await getSettings(tx);
    let bufferReason: string | null = null;
    if (buffer > 0) {
      const ms = buffer * 60_000;
      const near = await assertNoOverlap(tx, { vehicleId: b.vehicleId }, new Date(b.startAt.getTime() - ms), new Date(b.endAt.getTime() + ms), id).then(() => false, () => true);
      if (near && (input.bufferReason?.length ?? 0) < 5) throw conflict("BUFFER_OVERLAP", `Lịch cách lượt xe khác dưới ${buffer} phút. Ghi lý do nếu vẫn duyệt.`);
      if (near) bufferReason = input.bufferReason;
    }
    const tripKind = input.tripKind ?? b.tripKind;
    await tx.update(vehicleBookings).set({ ...decided, status: "APPROVED", driverId: d.id, tripKind, bufferReason }).where(eq(vehicleBookings.id, id));
    await audit(tx, ctx, { entity: "booking", entityId: id, departmentId: lx.id, action: "APPROVE", new: { driverCode: d.employeeCode, tripKind, bufferException: !!bufferReason }, reason: bufferReason ?? input.note });
    await notifyEmployees(tx, [d.id], { type: "TRIP", priority: "IMPORTANT", title: `Lịch lái xe ${v.plate}: ${b.destination}`, body: `${fmtDateTime(b.startAt)} – ${fmtDateTime(b.endAt)}`, url: "/vehicles" });
    return { status: "APPROVED" };
  });
}

/** Hủy được khi chờ duyệt, đã duyệt, hoặc đang đi mà chưa đến giờ khởi hành. Đã về/đã hủy/từ chối thì không. */
export const canCancelBooking = (b: { status: string; startAt: Date }, now = new Date()) =>
  ["REQUESTED", "APPROVED"].includes(b.status) || (b.status === "DISPATCHED" && b.startAt > now);

export async function cancelBooking(ctx: Ctx, id: string, reason: string) {
  return getDb().transaction(async (tx) => {
    const a = await access(tx, ctx);
    const [b] = await tx.select().from(vehicleBookings).where(eq(vehicleBookings.id, id)).for("update");
    if (!b || !(a.manage || b.requestedBy === ctx.user.id)) throw notFound("Lịch xe");
    // Đã bấm xuất xe nhưng chưa đến giờ khởi hành vẫn hủy được; quá giờ khởi hành thì phải kết thúc chuyến
    if (!canCancelBooking(b))
      throw conflict("INVALID_TRANSITION", b.status === "DISPATCHED" ? "Đã đến giờ khởi hành, không hủy được chuyến đang đi." : "Chuyến đã kết thúc hoặc đã hủy.");
    await tx.update(vehicleBookings).set({ status: "CANCELLED", decisionNote: reason }).where(eq(vehicleBookings.id, id));
    await audit(tx, ctx, { entity: "booking", entityId: id, departmentId: a.lx?.id, action: "CANCEL", old: { status: b.status }, reason });
    if (b.driverId) await notifyEmployees(tx, [b.driverId], { type: "TRIP", priority: "IMPORTANT", title: `Hủy chuyến: ${b.destination}`, body: reason, url: "/vehicles" });
  });
}

/* ---------- Chuyến đi ---------- */
async function tripForUpdate(tx: Conn, ctx: Ctx, id: string) {
  const a = await access(tx, ctx);
  const [b] = await tx.select().from(vehicleBookings).where(eq(vehicleBookings.id, id)).for("update");
  const isDriver = !!b?.driverId && b.driverId === ctx.user.employeeId;
  if (!b || !(a.manage || isDriver || b.requestedBy === ctx.user.id)) throw notFound("Lịch xe");
  if (!isDriver && !a.manage) throw forbidden("Chỉ lái xe được phân công ghi nhật ký chuyến.", "NOT_TRIP_DRIVER");
  return { b, v: await vehicleForUpdate(tx, b.vehicleId), lx: a.lx! };
}

/** Xuất xe: kiểm tra an toàn và giấy tờ tại thời điểm đi. Không có cách bỏ qua xe không an toàn. */
export async function dispatchTrip(ctx: Ctx, id: string, input: z.output<typeof zDispatch>) {
  const items = SAFETY_ITEMS.map((s) => {
    const got = input.items.find((x) => x.text === s.text);
    if (!got) throw invalid("CHECKLIST_INCOMPLETE", `Chưa kiểm tra: ${s.text}`);
    return { ...s, ok: got.ok, note: got.note };
  });
  const failed = items.filter((x) => !x.ok && x.critical);
  await getDb().transaction(async (tx) => {
    const { b, v, lx } = await tripForUpdate(tx, ctx, id);
    if (b.status !== "APPROVED") throw conflict("INVALID_TRANSITION", "Chỉ xuất xe cho chuyến đã được duyệt.");
    if (input.odoStart < v.odometer) throw invalid("INVALID_ODOMETER", `Số km phải từ ${v.odometer} trở lên.`);
    const reasons = await unsafeReasons(tx, v, vnDate());
    if (reasons.length) throw blockedError(reasons);
    await tx.insert(vehicleChecks).values({ vehicleId: v.id, bookingId: id, items, passed: !failed.length, note: input.note, checkedBy: ctx.user.id });
    if (failed.length) {
      const why = `Kiểm tra trước chuyến không đạt: ${failed.map((x) => x.text).join("; ")}`;
      await tx.update(vehicles).set({ blockedReason: why, blockedAt: new Date() }).where(eq(vehicles.id, v.id));
      await audit(tx, ctx, { entity: "vehicle", entityId: v.id, departmentId: lx.id, action: "BLOCK", reason: why });
      await notifyManagers(tx, lx.id, { type: "VEHICLE_UNSAFE", priority: "URGENT", requiresConfirm: true, title: `Xe ${v.plate} không đủ an toàn`, body: why, url: `/vehicles/${v.id}` });
      return;
    }
    await tx.update(vehicleBookings).set({ status: "DISPATCHED", departedAt: new Date(), odoStart: input.odoStart }).where(eq(vehicleBookings.id, id));
    await tx.update(vehicles).set({ odometer: input.odoStart }).where(eq(vehicles.id, v.id));
    await audit(tx, ctx, { entity: "booking", entityId: id, departmentId: lx.id, action: "DISPATCH", new: { odoStart: input.odoStart } });
  });
  // Kết quả kiểm tra không đạt phải được lưu lại, nên báo lỗi sau khi giao dịch đã ghi
  if (failed.length) throw conflict("SAFETY_CHECK_FAILED", `Không được xuất xe. Mục trọng yếu không đạt: ${failed.map((x) => x.text).join("; ")}. Xe đã tạm ngừng chờ trưởng phòng xử lý.`);
  return { status: "DISPATCHED" };
}

/** Ghi thực tế chuyến đi. Về muộn chỉ ghi nhật ký, không cộng hay trừ điểm. */
export async function returnTrip(ctx: Ctx, id: string, input: z.output<typeof zReturn>) {
  return getDb().transaction(async (tx) => {
    const { b, v, lx } = await tripForUpdate(tx, ctx, id);
    if (b.status !== "DISPATCHED") throw conflict("INVALID_TRANSITION", "Chuyến chưa xuất xe hoặc đã kết thúc.");
    const returnedAt = input.returnedAt ? new Date(input.returnedAt) : new Date();
    if (returnedAt < b.departedAt! || returnedAt.getTime() > Date.now() + 60_000) throw invalid("INVALID_DATES", "Giờ về phải sau giờ đi và không ở tương lai.");
    if (input.odoEnd < b.odoStart!) throw invalid("INVALID_ODOMETER", `Số km về phải từ ${b.odoStart} trở lên.`);
    await tx.update(vehicleBookings).set({ status: "RETURNED", returnedAt, odoEnd: input.odoEnd, costs: input.costs, journeyNote: input.note }).where(eq(vehicleBookings.id, id));
    await tx.update(vehicles).set({ odometer: Math.max(v.odometer, input.odoEnd) }).where(eq(vehicles.id, v.id));
    await audit(tx, ctx, { entity: "booking", entityId: id, departmentId: lx.id, action: "RETURN", new: { returnedAt, odoEnd: input.odoEnd, late: returnedAt > b.endAt } });
    return { status: "RETURNED", km: input.odoEnd - b.odoStart! };
  });
}

export async function reportIncident(ctx: Ctx, input: z.output<typeof zIncident>) {
  return getDb().transaction(async (tx) => {
    const a = await access(tx, ctx);
    if (!a.manage && !a.driver) throw forbidden("Chỉ nhóm Lái xe và trưởng phòng ghi nhận sự cố xe.");
    const v = await vehicleForUpdate(tx, input.vehicleId);
    if (input.bookingId) {
      const [b] = await tx.select().from(vehicleBookings).where(eq(vehicleBookings.id, input.bookingId));
      if (!b || b.vehicleId !== v.id || !(a.manage || b.driverId === ctx.user.employeeId)) throw notFound("Lịch xe");
    }
    const [i] = await tx.insert(vehicleIncidents).values({ ...input, reportedBy: ctx.user.id }).returning();
    const serious = input.severity !== "MINOR";
    await audit(tx, ctx, { entity: "vehicle", entityId: v.id, departmentId: a.lx!.id, action: "INCIDENT", new: { severity: input.severity, description: input.description } });
    await notifyManagers(tx, a.lx!.id, { type: "VEHICLE_INCIDENT", priority: serious ? "URGENT" : "IMPORTANT", requiresConfirm: serious, title: `Sự cố xe ${v.plate}`, body: input.description.slice(0, 300), url: `/vehicles/${v.id}` });
    return { id: i!.id, blocksVehicle: serious };
  });
}

export async function resolveIncident(ctx: Ctx, id: string, resolution: string) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const [i] = await tx.update(vehicleIncidents).set({ resolvedAt: new Date(), resolvedBy: ctx.user.id, resolution }).where(and(eq(vehicleIncidents.id, id), isNull(vehicleIncidents.resolvedAt))).returning();
    if (!i) throw conflict("ALREADY_DECIDED", "Sự cố không tồn tại hoặc đã xử lý.");
    await audit(tx, ctx, { entity: "vehicle", entityId: i.vehicleId, departmentId: lx.id, action: "RESOLVE_INCIDENT", reason: resolution });
  });
}

/* ---------- Gom chuyến thành việc KPI ---------- */
/**
 * Chuyến thường trong tuần của một lái xe = đúng một việc LX.01. Chuyến đặc biệt = một việc LX.02 riêng, không nằm trong LX.01.
 * Việc tạo ra vẫn phải nộp kết quả và nghiệm thu như mọi việc khác mới có điểm.
 */
export async function createWeekTask(ctx: Ctx, input: z.output<typeof zWeekTask>) {
  return getDb().transaction(async (tx) => {
    const lx = await assertManage(tx, ctx);
    const [d] = await tx.select().from(employees).where(eq(employees.id, input.driverId));
    if (!d) throw notFound("Nhân sự");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`trips:${d.id}:${input.weekStart}`}, 0))`);
    const special = !!input.bookingId;
    const trips = await tx
      .select()
      .from(vehicleBookings)
      .where(
        and(
          eq(vehicleBookings.driverId, d.id),
          eq(vehicleBookings.status, "RETURNED"),
          eq(vehicleBookings.tripKind, special ? "SPECIAL" : "NORMAL"),
          isNull(vehicleBookings.workPackageId),
          special ? eq(vehicleBookings.id, input.bookingId!) : and(gte(vehicleBookings.startAt, fromVn(input.weekStart)), lt(vehicleBookings.startAt, fromVn(addDays(input.weekStart, 7)))),
        ),
      )
      .orderBy(vehicleBookings.startAt)
      .for("update");
    const link = (taskId: string) => tx.update(vehicleBookings).set({ workPackageId: taskId }).where(inArray(vehicleBookings.id, trips.map((t) => t.id)));
    if (!special) {
      const [had] = await tx
        .select({ id: workPackages.id })
        .from(workPackages)
        .innerJoin(jobs, eq(jobs.id, workPackages.jobId))
        .where(and(eq(jobs.code, "LX.01"), eq(workPackages.workWeekStart, input.weekStart), ne(workPackages.status, "DA_HUY"), sql`EXISTS (SELECT 1 FROM task_assignments ta WHERE ta.work_package_id = ${workPackages.id} AND ta.employee_id = ${d.id})`));
      if (had) {
        // Đã có việc tuần: chỉ gắn thêm chuyến làm căn cứ, không tạo thêm điểm
        if (!trips.length) throw conflict("WEEK_TASK_EXISTS", "Tuần này đã có việc tổng hợp chuyến thường và không còn chuyến nào chưa gắn.", [{ taskId: had.id }]);
        await link(had.id);
        await audit(tx, ctx, { entity: "task", entityId: had.id, departmentId: lx.id, action: "LINK_TRIPS", new: { trips: trips.length } });
        return { taskId: had.id, trips: trips.length, created: false };
      }
    }
    if (!trips.length) throw conflict("NO_TRIPS", special ? "Chuyến chưa hoàn thành, không phải chuyến đặc biệt hoặc đã gắn việc." : "Không có chuyến thường đã hoàn thành trong tuần này.");
    const first = vnDate(trips[0]!.startAt);
    const week = special ? weekStartOf(first) : input.weekStart;
    const km = trips.reduce((n, t) => n + (t.odoEnd! - t.odoStart!), 0);
    const made = await createTaskTx(
      tx,
      ctx,
      zTask.parse({
        departmentCode: "LX",
        workWeekStart: week,
        jobCode: special ? "LX.02" : "LX.01",
        title: special ? `Chuyến đặc biệt: ${trips[0]!.destination}` : `Chuyến công tác thông thường ${isoWeekLabel(week)}`,
        expectedOutput: `Nhật ký chuyến đầy đủ, có xác nhận (${trips.length} chuyến, ${km} km).`,
        startAt: fromVn(special ? first : week, "00:00").toISOString(),
        dueAt: fromVn(special ? vnDate(trips[0]!.endAt) : addDays(week, 6), "23:00").toISOString(),
        scaleFactor: input.scaleFactor,
        scaleReason: input.scaleReason,
        scopeKey: special ? `Chuyến ${trips[0]!.id}` : "Chuyến thường trong tuần",
        assignees: [{ employeeId: d.id }],
        // Chuyến đã chạy xong: nếu hạn đã qua thì là ghi nhận bổ sung theo nhật ký chuyến
        backfillReason: `Tổng hợp từ nhật ký ${trips.length} chuyến đã hoàn thành`,
        adHocReason: special ? "Chuyến đặc biệt được giao riêng" : "Tổng hợp chuyến thường trong tuần",
      }),
    );
    await link(made.id);
    return { taskId: made.id, trips: trips.length, created: true };
  });
}

/** Cảnh báo hạn giấy tờ/bảo dưỡng: chỉ nhắc, không tự tạo việc hay điểm. */
export async function vehicleAlerts(conn: Conn) {
  const lx = await lxOf(conn);
  if (!lx) return 0;
  const today = vnDate();
  const soon = addDays(today, (await getSettings(conn)).vehicleAlertDays);
  const rows = await conn
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.isActive, true), or(sql`${vehicles.inspectionUntil} <= ${soon}`, sql`${vehicles.insuranceUntil} <= ${soon}`, sql`${vehicles.nextServiceDate} <= ${soon}`, sql`${vehicles.odometer} >= ${vehicles.nextServiceOdo} - 500`)));
  for (const v of rows)
    await notifyManagers(conn, lx.id, {
      type: "VEHICLE_DUE",
      priority: "IMPORTANT",
      title: `Xe ${v.plate}: giấy tờ hoặc bảo dưỡng sắp đến hạn`,
      body: dueItems(v, today, soon).join("; "),
      url: `/vehicles/${v.id}`,
      dedupeKey: `vehicle-due:${v.id}:${v.inspectionUntil}:${v.insuranceUntil}:${v.nextServiceDate}:${v.nextServiceOdo}`,
    });
  return rows.length;
}
