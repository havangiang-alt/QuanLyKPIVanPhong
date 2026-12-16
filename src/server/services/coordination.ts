/** Điều phối công việc tuần: ba khu vực, đề xuất của nhân viên, ưu tiên, chuyển giao, việc khẩn, quá tải. */
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, lt, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, employeeMonthTargets, employees, jobs, overloadRequests, taskAssignments, taskDecisions, taskProposals, taskSubmissions, users, workPackages } from "@/db/schema";
import { PRIORITIES } from "@/domain/constants";
import { Decimal, sumDec } from "@/domain/kpi";
import { addDays, fromVn, isoWeekday, isoWeekLabel, vnDate, weekStartOf } from "@/domain/time";
import { conflict, forbidden, invalid, notFound, scopeDenied } from "@/lib/errors";
import { PRIORITY } from "@/lib/labels";
import { zDate, zDateTime, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers } from "../audit";
import { assertNotSelf, assertReadDept, canReadDept, managesDept, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { changeDeadlineTx, type DecisionLink, log, packageForUpdate, setAssignment } from "./execution";
import { assertPeriodsWritable } from "./period";
import { assertBackfill, createTaskTx, taskRows, zTask } from "./tasks";

const zWeek = zDate.refine((d) => isoWeekday(d) === 1, "Tuần phải bắt đầu từ thứ Hai");
/** Điều phối và duyệt đề xuất là việc của trưởng phòng/phụ trách, lãnh đạo chỉ theo dõi. */
function assertCoordinator(ctx: Ctx, departmentId: string) {
  if (!managesDept(ctx.user, departmentId)) throw canReadDept(ctx.user, departmentId) ? forbidden("Chỉ Trưởng phòng Hành chính hoặc phụ trách nhóm được điều phối.") : scopeDenied();
}

/* ---------- Tuần ba khu vực ---------- */
export const zBoard = z.object({ weekStart: zWeek.default(() => weekStartOf(vnDate())), departmentId: z.guid().optional(), employeeId: z.guid().optional(), mine: z.enum(["1"]).optional() });

/**
 * A. Chuyển tiếp: giao từ tuần trước mà còn hạn sang tuần này hoặc chưa được nghiệm thu. Vẫn là chính việc đó, không tạo bản sao.
 * B. Theo kế hoạch. C. Phát sinh.
 */
export async function weekBoard(ctx: Ctx, q: z.output<typeof zBoard>) {
  const scope = q.mine ? [] : readableDeptIds(ctx.user);
  const own = scope !== null && !scope.length;
  if (!own && q.departmentId) assertReadDept(ctx.user, q.departmentId);
  const me = own ? (ctx.user.employeeId ?? "00000000-0000-0000-0000-000000000000") : q.employeeId;
  const monday = fromVn(q.weekStart);
  const base: (SQL | undefined)[] = [
    eq(workPackages.publishState, "PUBLISHED"),
    !own && scope ? inArray(workPackages.departmentId, scope) : undefined,
    !own && q.departmentId ? eq(workPackages.departmentId, q.departmentId) : undefined,
    me ? sql`EXISTS (SELECT 1 FROM task_assignments ta WHERE ta.work_package_id = ${workPackages.id} AND ta.employee_id = ${me})` : undefined,
  ];
  const db = getDb();
  const opt = { onlyEmployeeId: me, limit: 1000 };
  const [carry, current] = await Promise.all([
    taskRows(
      db,
      [
        ...base,
        lt(workPackages.workWeekStart, q.weekStart),
        ne(workPackages.status, "DA_HUY"),
        sql`EXISTS (SELECT 1 FROM task_assignments ta
              WHERE ta.work_package_id = ${workPackages.id} ${me ? sql`AND ta.employee_id = ${me}` : sql``}
                AND ta.progress_status <> 'DA_HUY' AND (ta.progress_status <> 'DA_NGHIEM_THU' OR ${workPackages.dueAt} >= ${monday}))`,
      ],
      opt,
    ),
    taskRows(db, [...base, eq(workPackages.workWeekStart, q.weekStart)], opt),
  ]);
  return {
    weekStart: q.weekStart,
    weekLabel: isoWeekLabel(q.weekStart),
    carryover: carry,
    planned: current.filter((t) => !t.adHocReason),
    adHoc: current.filter((t) => t.adHocReason),
  };
}

/* ---------- Đề xuất của nhân viên ---------- */
const zHm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ (HH:mm)");
/** Thời điểm bắt đầu/hạn của đề xuất, tính từ ngày + giờ nhân viên nhập. */
function proposalTimes(weekStart: string, x: { startDate?: string; startTime?: string; dueDate: string; dueTime?: string }, dueDate = x.dueDate) {
  const start = x.startDate && x.startDate >= weekStart && x.startDate <= addDays(weekStart, 6) ? x.startDate : weekStart;
  return { startAt: fromVn(start, x.startTime ?? "08:00"), dueAt: fromVn(dueDate, x.dueTime ?? "17:30") };
}

export const zProposal = z.object({
  weekStart: zWeek,
  jobCode: z.string().min(1).max(30),
  title: zText(3, 400),
  expectedOutput: zText(3, 4000),
  scaleFactor: z.enum(["1", "1.5", "2"]).default("1"),
  scaleReason: zOptText(1000),
  scopeKey: zOptText(250),
  startDate: zDate.optional(),
  dueDate: zDate,
  /** Giờ bắt đầu/kết thúc HH:mm; mặc định 08:00/17:30 */
  startTime: zHm.optional(),
  dueTime: zHm.optional(),
  note: zOptText(1000),
  /** Việc đã làm nhưng chưa kịp tạo (hạn đã qua) */
  backfillReason: zOptText(1000),
});
export const zProposalQuery = z.object({ weekStart: zWeek.optional(), status: z.enum(["SUBMITTED", "APPROVED", "REJECTED", "WITHDRAWN"]).optional(), departmentId: z.guid().optional(), mine: z.enum(["1"]).optional() });
export const zProposalDecide = z.object({ approve: z.boolean(), note: zOptText(1000), scaleFactor: z.enum(["1", "1.5", "2"]).optional(), dueDate: zDate.optional() });

export async function createProposal(ctx: Ctx, input: z.output<typeof zProposal>) {
  const me = ctx.user.employeeId;
  if (!me) throw forbidden("Chỉ nhân viên có hồ sơ nhân sự mới đề xuất được công việc.");
  if (input.dueDate < input.weekStart) throw invalid("INVALID_DATES", "Thời hạn phải từ đầu tuần đã chọn trở đi.");
  const t = proposalTimes(input.weekStart, input);
  if (t.dueAt <= t.startAt) throw invalid("INVALID_DATES", "Giờ kết thúc phải sau giờ bắt đầu.");
  assertBackfill({ startAt: t.startAt.toISOString(), dueAt: t.dueAt.toISOString(), backfillReason: input.backfillReason });
  return getDb().transaction(async (tx) => {
    const [d] = await tx.select().from(departments).where(eq(departments.id, ctx.user.employeeDepartmentId!));
    const [job] = await tx.select().from(jobs).where(eq(jobs.code, input.jobCode));
    if (!job || job.departmentId !== d!.id || job.isArchived) throw invalid("JOB_DEPARTMENT_MISMATCH", "Mã công việc không thuộc nhóm của anh/chị hoặc đã ngừng dùng.");
    const { weekStart, ...payload } = input;
    const [p] = await tx.insert(taskProposals).values({ employeeId: me, departmentId: d!.id, weekStart, payload }).returning();
    await audit(tx, ctx, { entity: "proposal", entityId: p!.id, departmentId: d!.id, action: "SUBMIT", new: { jobCode: input.jobCode, title: input.title, weekStart } });
    await notifyManagers(tx, d!.id, { type: "PROPOSAL", title: `${ctx.user.displayName} đề xuất: ${input.title}`, url: "/proposals" });
    return { id: p!.id, status: p!.status };
  });
}

export async function listProposals(ctx: Ctx, q: z.output<typeof zProposalQuery>) {
  const scope = q.mine ? [] : readableDeptIds(ctx.user);
  const own = scope !== null && !scope.length;
  const rows = await getDb()
    .select({ p: taskProposals, fullName: employees.fullName, employeeCode: employees.employeeCode, departmentName: departments.name, decidedByName: users.displayName })
    .from(taskProposals)
    .innerJoin(employees, eq(employees.id, taskProposals.employeeId))
    .innerJoin(departments, eq(departments.id, taskProposals.departmentId))
    .leftJoin(users, eq(users.id, taskProposals.decidedBy))
    .where(
      and(
        own ? (ctx.user.employeeId ? eq(taskProposals.employeeId, ctx.user.employeeId) : sql`false`) : scope ? inArray(taskProposals.departmentId, scope) : undefined,
        q.departmentId ? eq(taskProposals.departmentId, q.departmentId) : undefined,
        q.weekStart ? eq(taskProposals.weekStart, q.weekStart) : undefined,
        q.status ? eq(taskProposals.status, q.status) : undefined,
      ),
    )
    .orderBy(desc(taskProposals.createdAt))
    .limit(300);
  return { items: rows.map(({ p, ...r }) => ({ ...p, payload: p.payload as unknown as Omit<z.output<typeof zProposal>, "weekStart">, ...r })) };
}

export async function withdrawProposal(ctx: Ctx, id: string) {
  const [p] = await getDb()
    .update(taskProposals)
    .set({ status: "WITHDRAWN", decidedAt: new Date() })
    .where(and(eq(taskProposals.id, id), eq(taskProposals.employeeId, ctx.user.employeeId ?? randomUUID()), eq(taskProposals.status, "SUBMITTED")))
    .returning();
  if (!p) throw notFound("Đề xuất đang chờ duyệt");
}

/** Duyệt = đưa vào kế hoạch tuần dưới dạng nháp; kế hoạch đã công bố thì giao ngay như việc phát sinh. Điểm luôn do máy chủ tính. */
export async function decideProposal(ctx: Ctx, id: string, input: z.output<typeof zProposalDecide>) {
  return getDb().transaction(async (tx) => {
    const [p] = await tx.select().from(taskProposals).where(eq(taskProposals.id, id)).for("update");
    if (!p || !canReadDept(ctx.user, p.departmentId)) throw notFound("Đề xuất");
    assertCoordinator(ctx, p.departmentId);
    assertNotSelf(ctx.user, p.employeeId);
    if (p.status !== "SUBMITTED") throw conflict("ALREADY_DECIDED", "Đề xuất đã được xử lý.");
    let taskId: string | null = null;
    let published = false;
    if (input.approve) {
      const [d] = await tx.select().from(departments).where(eq(departments.id, p.departmentId));
      const x = zProposal.omit({ weekStart: true }).parse(p.payload);
      const t = proposalTimes(p.weekStart, x, input.dueDate ?? x.dueDate);
      if (t.dueAt <= t.startAt) throw invalid("INVALID_DATES", "Hạn mới phải sau thời điểm bắt đầu.");
      const task = zTask.parse({
        departmentCode: d!.code,
        workWeekStart: p.weekStart,
        jobCode: x.jobCode,
        title: x.title,
        expectedOutput: x.expectedOutput,
        managerNotes: x.note,
        scaleFactor: input.scaleFactor ?? x.scaleFactor,
        scaleReason: x.scaleReason,
        scopeKey: x.scopeKey,
        startAt: t.startAt.toISOString(),
        dueAt: t.dueAt.toISOString(),
        assignees: [{ employeeId: p.employeeId }],
        // Duyệt muộn khi hạn đã qua: vẫn là việc nhân viên đã làm, ghi nhận bổ sung
        backfillReason: x.backfillReason ?? (t.dueAt < new Date() ? `Đề xuất được duyệt sau hạn: ${x.title}` : null),
      });
      const [plan] = (await tx.execute<{ status: string }>(sql`SELECT status FROM work_plans WHERE department_id = ${p.departmentId} AND week_start = ${p.weekStart}`)).rows;
      published = plan?.status === "PUBLISHED";
      const made = await createTaskTx(tx, ctx, published ? { ...task, adHocReason: `Đề xuất được duyệt: ${input.note ?? x.title}` } : task);
      taskId = made.id;
    } else if ((input.note?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Từ chối phải ghi lý do (tối thiểu 5 ký tự).");
    await tx.update(taskProposals).set({ status: input.approve ? "APPROVED" : "REJECTED", decisionNote: input.note, decidedBy: ctx.user.id, decidedAt: new Date(), workPackageId: taskId }).where(eq(taskProposals.id, id));
    await audit(tx, ctx, { entity: "proposal", entityId: id, departmentId: p.departmentId, action: input.approve ? "APPROVE" : "REJECT", new: { taskId }, reason: input.note });
    await notifyEmployees(tx, [p.employeeId], { type: "PROPOSAL_DECIDED", title: `Đề xuất ${input.approve ? "được duyệt" : "không được duyệt"}: ${String(p.payload.title)}`, body: input.note ?? undefined, url: "/week" });
    return { taskId, published };
  });
}

/* ---------- Ưu tiên, chuyển giao, việc khẩn ---------- */
export const zPriority = z.object({ priority: z.enum(PRIORITIES), reason: zText(5, 1000) });
export const zReassign = z.object({ assignmentId: z.guid(), employeeId: z.guid(), reason: zText(5, 1000) });
export const zReplan = z.object({
  reason: zText(5, 1000),
  overloadId: z.guid().optional(),
  impacts: z
    .array(z.object({ taskId: z.guid(), dueAt: zDateTime.optional(), priority: z.enum(PRIORITIES).optional() }).refine((x) => x.dueAt || x.priority, "Chọn hạn mới hoặc mức ưu tiên mới"))
    .min(1, "Chọn ít nhất một việc bị ảnh hưởng")
    .max(50),
});

async function setPriorityTx(tx: Conn, ctx: Ctx, id: string, input: z.output<typeof zPriority>, link: DecisionLink) {
  const { p, as } = await packageForUpdate(tx, ctx, id, true);
  assertCoordinator(ctx, p.departmentId);
  if (["DA_NGHIEM_THU", "DA_HUY"].includes(p.status)) throw conflict("INVALID_TRANSITION", "Việc đã kết thúc, không đổi ưu tiên.");
  if (p.priority === input.priority) throw invalid("NO_CHANGE", "Mức ưu tiên không thay đổi.");
  await tx.update(workPackages).set({ priority: input.priority, rowVersion: p.rowVersion + 1, updatedAt: new Date() }).where(eq(workPackages.id, id));
  await tx.insert(taskDecisions).values({ ...link, workPackageId: id, decisionType: "PRIORITY", oldData: { priority: p.priority }, newData: { priority: input.priority }, reason: input.reason, decidedBy: ctx.user.id });
  await log(tx, ctx, { packageId: id, kind: "DECISION", note: `Ưu tiên ${PRIORITY[p.priority]} → ${PRIORITY[input.priority]}: ${input.reason}` });
  await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "CHANGE_PRIORITY", old: { priority: p.priority }, new: { priority: input.priority }, reason: input.reason });
  const urgent = input.priority === "URGENT";
  await notifyEmployees(tx, as.map((a) => a.employeeId), { type: "PRIORITY_CHANGED", priority: urgent ? "URGENT" : "NORMAL", requiresConfirm: urgent, title: `Ưu tiên ${PRIORITY[input.priority]}: ${p.title}`, body: input.reason, url: `/my/tasks/${id}` });
}
export const changePriority = (ctx: Ctx, id: string, input: z.output<typeof zPriority>) => getDb().transaction((tx) => setPriorityTx(tx, ctx, id, input, { batchId: randomUUID() }));

/** Chuyển lượt việc cho người khác: tỷ lệ và điểm giao giữ nguyên, quỹ điểm của gói không đổi. */
export async function reassign(ctx: Ctx, id: string, input: z.output<typeof zReassign>) {
  return getDb().transaction(async (tx) => {
    const { p, as } = await packageForUpdate(tx, ctx, id, false);
    assertCoordinator(ctx, p.departmentId);
    const a = as.find((x) => x.id === input.assignmentId);
    if (!a) throw notFound("Lượt việc");
    if (!["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "CHO_XU_LY", "TAM_DUNG"].includes(a.progressStatus)) throw conflict("INVALID_TRANSITION", "Chỉ chuyển giao việc chưa nộp kết quả.");
    if (as.some((x) => x.employeeId === input.employeeId)) throw conflict("ALREADY_ASSIGNED", "Người này đã tham gia việc.");
    if (await tx.$count(taskSubmissions, eq(taskSubmissions.assignmentId, a.id))) throw conflict("HAS_SUBMISSION", "Người hiện tại đã từng nộp kết quả; nghiệm thu phần đã làm hoặc hủy rồi giao việc mới.");
    const [to] = await tx.select().from(employees).where(eq(employees.id, input.employeeId));
    if (!to || !managesDept(ctx.user, to.departmentId) || (p.calcMode !== "KPI7" && to.departmentId !== p.departmentId)) throw scopeDenied();
    if (to.employmentStatus !== "ACTIVE") throw invalid("EMPLOYEE_NOT_ACTIVE", `${to.fullName} đang nghỉ hoặc đã ngừng làm việc.`);
    await assertPeriodsWritable(tx, null, [to.id], p.performanceMonth);
    const [from] = await tx.select().from(employees).where(eq(employees.id, a.employeeId));
    await setAssignment(tx, a.id, { employeeId: to.id, progressStatus: "CHUA_THUC_HIEN", progressPercent: 0, acknowledgedAt: null, pauseReviewDate: null });
    const change = { old: { employeeId: from!.id, name: from!.fullName, status: a.progressStatus, percent: a.progressPercent }, new: { employeeId: to.id, name: to.fullName } };
    await tx.insert(taskDecisions).values({ batchId: randomUUID(), workPackageId: id, decisionType: "REASSIGN", oldData: change.old, newData: change.new, reason: input.reason, decidedBy: ctx.user.id });
    await log(tx, ctx, { packageId: id, kind: "DECISION", note: `Chuyển giao ${from!.fullName} → ${to.fullName}: ${input.reason}` });
    await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "REASSIGN", ...change, reason: input.reason });
    await notifyEmployees(tx, [from!.id], { type: "TASK_REASSIGNED", title: `Việc đã chuyển cho người khác: ${p.title}`, body: input.reason, url: "/week" });
    await notifyEmployees(tx, [to.id], { type: "TASK_ASSIGNED", title: `Việc được chuyển giao: ${p.title}`, body: input.reason, url: `/my/tasks/${id}` });
  });
}

/** Việc khẩn làm ảnh hưởng việc khác: cùng một quyết định, lưu hạn/ưu tiên trước và sau của từng việc. Không tự trừ điểm hay kết luận lỗi. */
export async function replan(ctx: Ctx, urgentTaskId: string | null, input: z.output<typeof zReplan>) {
  return getDb().transaction(async (tx) => {
    if (urgentTaskId) {
      const [u] = await tx.select().from(workPackages).where(eq(workPackages.id, urgentTaskId));
      if (!u || !canReadDept(ctx.user, u.departmentId)) throw notFound("Công việc");
      assertCoordinator(ctx, u.departmentId);
      if (u.priority !== "URGENT") throw conflict("NOT_URGENT", "Chỉ ghi tác động cho việc có mức ưu tiên Khẩn.");
      if (input.impacts.some((x) => x.taskId === urgentTaskId)) throw invalid("INVALID_IMPACT", "Việc khẩn không nằm trong danh sách bị ảnh hưởng.");
    }
    const link = { batchId: randomUUID(), urgentTaskId, overloadId: input.overloadId ?? null };
    for (const x of [...input.impacts].sort((a, b) => a.taskId.localeCompare(b.taskId))) {
      const [p] = await tx.select({ d: workPackages.departmentId }).from(workPackages).where(eq(workPackages.id, x.taskId));
      if (!p || !canReadDept(ctx.user, p.d)) throw notFound("Công việc");
      assertCoordinator(ctx, p.d);
      if (x.dueAt) await changeDeadlineTx(tx, ctx, x.taskId, { dueAt: x.dueAt, reason: input.reason }, link);
      if (x.priority) await setPriorityTx(tx, ctx, x.taskId, { priority: x.priority, reason: input.reason }, link);
    }
    return { batchId: link.batchId, changed: input.impacts.length };
  });
}

/* ---------- Quá tải ---------- */
export const zOverload = z.object({ weekStart: zWeek, reason: zText(10, 2000) });
export const zOverloadDecide = z.object({ resolved: z.boolean(), note: zText(5, 2000) });

export async function reportOverload(ctx: Ctx, input: z.output<typeof zOverload>) {
  const me = ctx.user.employeeId;
  if (!me) throw forbidden("Chỉ nhân viên có hồ sơ nhân sự mới báo quá tải.");
  return getDb().transaction(async (tx) => {
    if (await tx.$count(overloadRequests, and(eq(overloadRequests.employeeId, me), eq(overloadRequests.weekStart, input.weekStart), eq(overloadRequests.status, "OPEN"))))
      throw conflict("OVERLOAD_EXISTS", "Anh/chị đã báo quá tải cho tuần này, đang chờ trưởng phòng xử lý.");
    const [o] = await tx.insert(overloadRequests).values({ employeeId: me, ...input }).returning();
    await audit(tx, ctx, { entity: "overload", entityId: o!.id, departmentId: ctx.user.employeeDepartmentId, action: "CREATE", new: { weekStart: input.weekStart }, reason: input.reason });
    await notifyManagers(tx, ctx.user.employeeDepartmentId!, { type: "OVERLOAD", priority: "IMPORTANT", title: `${ctx.user.displayName} báo quá tải`, body: input.reason, url: "/workload" });
    return { id: o!.id };
  });
}

export async function decideOverload(ctx: Ctx, id: string, input: z.output<typeof zOverloadDecide>) {
  return getDb().transaction(async (tx) => {
    const [o] = await tx.select({ o: overloadRequests, d: employees.departmentId }).from(overloadRequests).innerJoin(employees, eq(employees.id, overloadRequests.employeeId)).where(eq(overloadRequests.id, id)).for("update");
    if (!o || !canReadDept(ctx.user, o.d)) throw notFound("Báo cáo quá tải");
    assertCoordinator(ctx, o.d);
    assertNotSelf(ctx.user, o.o.employeeId);
    if (o.o.status !== "OPEN") throw conflict("ALREADY_DECIDED", "Đã được xử lý.");
    await tx.update(overloadRequests).set({ status: input.resolved ? "RESOLVED" : "DECLINED", decisionNote: input.note, decidedBy: ctx.user.id, decidedAt: new Date() }).where(eq(overloadRequests.id, id));
    await audit(tx, ctx, { entity: "overload", entityId: id, departmentId: o.d, action: input.resolved ? "RESOLVE" : "DECLINE", reason: input.note });
    await notifyEmployees(tx, [o.o.employeeId], { type: "OVERLOAD_DECIDED", title: "Trưởng phòng đã phản hồi báo quá tải", body: input.note, url: "/week" });
  });
}

/** Tải việc theo người: điểm giao tuần/tháng so với mục tiêu, việc trùng hạn, báo quá tải. Chỉ là tín hiệu, không tự đổi điểm. */
export async function workload(ctx: Ctx, weekStart: string, departmentId?: string) {
  if (departmentId) assertReadDept(ctx.user, departmentId);
  const scope = departmentId ? [departmentId] : readableDeptIds(ctx.user);
  if (scope && !scope.length) throw scopeDenied();
  const db = getDb();
  const month = addDays(weekStart, 3).slice(0, 7);
  const [staff, work, targets, flags] = await Promise.all([
    db
      .select({ id: employees.id, employeeCode: employees.employeeCode, fullName: employees.fullName, jobTitle: employees.jobTitle, departmentId: employees.departmentId, departmentName: departments.name })
      .from(employees)
      .innerJoin(departments, eq(departments.id, employees.departmentId))
      .where(and(eq(employees.employmentStatus, "ACTIVE"), scope ? inArray(employees.departmentId, scope) : undefined))
      .orderBy(departments.sortOrder, employees.employeeCode),
    db
      .select({ taskId: workPackages.id, title: workPackages.title, priority: workPackages.priority, week: workPackages.workWeekStart, month: workPackages.performanceMonth, dueAt: workPackages.dueAt, backfill: workPackages.backfillReason, employeeId: taskAssignments.employeeId, status: taskAssignments.progressStatus, points: taskAssignments.assignedPointsSnapshot })
      .from(taskAssignments)
      .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
      .where(and(eq(workPackages.publishState, "PUBLISHED"), ne(taskAssignments.progressStatus, "DA_HUY"), gte(workPackages.performanceMonth, addDays(weekStart, -62).slice(0, 7)))),
    db.select().from(employeeMonthTargets).where(and(eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "APPROVED"))),
    db.select().from(overloadRequests).where(eq(overloadRequests.status, "OPEN")),
  ]);
  return {
    weekStart,
    month,
    items: staff.map((e) => {
      const mine = work.filter((w) => w.employeeId === e.id);
      const open = mine.filter((w) => !["DA_NGHIEM_THU", "CHO_NGHIEM_THU"].includes(w.status) && w.week <= weekStart);
      const perDay = new Map<string, number>();
      for (const w of open) perDay.set(vnDate(w.dueAt), (perDay.get(vnDate(w.dueAt)) ?? 0) + 1);
      const monthPoints = sumDec(mine.filter((w) => w.month === month).map((w) => w.points));
      const target = targets.find((t) => t.employeeId === e.id)?.monthlyPoints ?? null;
      return {
        ...e,
        target,
        weekPoints: sumDec(mine.filter((w) => w.week === weekStart).map((w) => w.points)).toFixed(6),
        monthPoints: monthPoints.toFixed(6),
        ratio: target ? monthPoints.mul(100).div(target).toFixed(2, Decimal.ROUND_DOWN) : null,
        openTasks: open.map((w) => ({ id: w.taskId, title: w.title, priority: w.priority, dueAt: w.dueAt, points: w.points })),
        overdue: open.filter((w) => !w.backfill && w.dueAt < new Date()).length,
        sameDayMax: Math.max(0, ...perDay.values()),
        overload: flags.filter((f) => f.employeeId === e.id).map((f) => ({ id: f.id, weekStart: f.weekStart, reason: f.reason, createdAt: f.createdAt })),
      };
    }),
  };
}
