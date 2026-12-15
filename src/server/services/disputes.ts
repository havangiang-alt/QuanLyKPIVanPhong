/** Khiếu nại, ngoại lệ, thưởng/phạt điểm KPI. */
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  appeals,
  departments,
  employeeMonthTargets,
  employees,
  jobs,
  kpiExceptions,
  monthlyEmployeeScores,
  monthlyReports,
  scoreAdjustments,
  taskAssignments,
  taskReviews,
  users,
  workPackages,
} from "@/db/schema";
import { EXCEPTION_TYPES, OPEN_APPEAL_STATUSES } from "@/domain/constants";
import { fmtMonth } from "@/lib/labels";
import { Decimal } from "@/domain/kpi";
import { vnDate } from "@/domain/time";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { zDecimal, zMonth, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers, notifyRole, notifyUsers } from "../audit";
import { approvalReason, assertApprover, assertManageDept, assertNotSelf, canReadDept, hasRole, isApprover, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { correctReviewTx, reopenTx } from "./execution";
import { assertPeriodsWritable, getSettings, lockPeriod } from "./period";
import { approveTargetTx, policyForDisplay, proposeTargetTx } from "./policy";

const DAY = 86_400_000;

/** Phạm vi đọc: lãnh đạo/quản trị tất cả, phụ trách theo bộ phận, nhân viên chỉ của mình. */
function visibility(ctx: Ctx, mineOnly = false): SQL | undefined {
  const scope = mineOnly ? [] : readableDeptIds(ctx.user);
  if (scope === null) return undefined;
  if (scope.length) return inArray(employees.departmentId, scope);
  if (!ctx.user.employeeId) return sql`false`;
  return eq(employees.id, ctx.user.employeeId);
}

/* ---------- Khiếu nại ---------- */
export const zAppealCreate = z
  .object({ assignmentId: z.guid().optional(), monthlyScoreId: z.guid().optional(), reason: zText(10, 4000) })
  .refine((v) => !!v.assignmentId !== !!v.monthlyScoreId, "Chọn đúng một đối tượng khiếu nại: công việc hoặc kết quả tháng");
export const zAppealQuery = z.object({ status: z.enum(["OPEN_ALL", "CLOSED"]).optional(), month: zMonth.optional(), mine: z.enum(["1"]).optional() });

export async function createAppeal(ctx: Ctx, input: z.output<typeof zAppealCreate>) {
  const me = ctx.user.employeeId;
  if (!me) throw forbidden("Chỉ nhân viên có hồ sơ nhân sự mới gửi được khiếu nại.");
  return getDb().transaction(async (tx) => {
    const settings = await getSettings(tx);
    let subject: { departmentId: string; month: string; since: Date; title: string; reviewId: string | null };
    if (input.assignmentId) {
      const [r] = await tx
        .select({ a: taskAssignments, p: workPackages, reviewedAt: taskReviews.reviewedAt })
        .from(taskAssignments)
        .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
        .leftJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId))
        .where(and(eq(taskAssignments.id, input.assignmentId), eq(taskAssignments.employeeId, me)));
      if (!r) throw notFound("Công việc");
      if (r.a.progressStatus !== "DA_NGHIEM_THU" || !r.reviewedAt) throw conflict("INVALID_TRANSITION", "Chỉ khiếu nại việc đã có kết quả nghiệm thu.");
      subject = { departmentId: r.p.departmentId, month: r.p.performanceMonth, since: r.reviewedAt, title: r.p.title, reviewId: r.a.currentReviewId };
    } else {
      const [r] = await tx
        .select({ s: monthlyEmployeeScores, m: monthlyReports })
        .from(monthlyEmployeeScores)
        .innerJoin(monthlyReports, eq(monthlyReports.id, monthlyEmployeeScores.reportVersionId))
        .where(and(eq(monthlyEmployeeScores.id, input.monthlyScoreId!), eq(monthlyEmployeeScores.employeeId, me)));
      if (!r) throw notFound("Kết quả KPI tháng");
      if (r.m.status !== "LOCKED") throw conflict("REPORT_SUPERSEDED", "Bản kết quả này đã được thay thế. Khiếu nại trên bản hiện hành.");
      subject = { departmentId: r.m.departmentId, month: r.m.performanceMonth, since: r.m.lockedAt!, title: `KPI tháng ${fmtMonth(r.m.performanceMonth)}`, reviewId: null };
    }
    if (settings.appealSubmitDays && Date.now() > subject.since.getTime() + settings.appealSubmitDays * DAY)
      throw conflict("APPEAL_EXPIRED", `Đã quá hạn nộp khiếu nại (${settings.appealSubmitDays} ngày kể từ khi có kết quả).`);
    await lockPeriod(tx, subject.departmentId, subject.month);
    const seq = (await tx.execute<{ n: string }>(sql`SELECT nextval('appeal_code_seq') AS n`)).rows[0]!.n;
    const target = input.assignmentId ? eq(appeals.assignmentId, input.assignmentId) : eq(appeals.monthlyScoreId, input.monthlyScoreId!);
    if (await tx.$count(appeals, and(target, inArray(appeals.status, OPEN_APPEAL_STATUSES)))) throw conflict("APPEAL_EXISTS", "Đã có khiếu nại đang xử lý cho nội dung này.");
    const [a] = await tx
      .insert(appeals)
      .values({
        code: `KN-${vnDate().slice(0, 4)}-${String(seq).padStart(4, "0")}`,
        employeeId: me,
        assignmentId: input.assignmentId,
        monthlyScoreId: input.monthlyScoreId,
        reviewId: subject.reviewId,
        performanceMonth: subject.month,
        reason: input.reason,
        dueAt: settings.appealResolveDays ? new Date(Date.now() + settings.appealResolveDays * DAY) : null,
      })
      .returning();
    await audit(tx, ctx, { entity: "appeal", entityId: a!.id, departmentId: subject.departmentId, action: "CREATE", new: { code: a!.code, month: subject.month }, reason: input.reason });
    await notifyManagers(tx, subject.departmentId, { type: "APPEAL_OPEN", title: `Khiếu nại ${a!.code}: ${subject.title}`, url: "/appeals/manage" });
    return { id: a!.id, code: a!.code, status: a!.status };
  });
}

const appealSelect = () =>
  getDb()
    .select({
      id: appeals.id,
      code: appeals.code,
      status: appeals.status,
      performanceMonth: appeals.performanceMonth,
      reason: appeals.reason,
      responseText: appeals.responseText,
      respondedAt: appeals.respondedAt,
      escalationReason: appeals.escalationReason,
      decisionText: appeals.decisionText,
      decidedAt: appeals.decidedAt,
      decidedBy: users.displayName,
      dueAt: appeals.dueAt,
      createdAt: appeals.createdAt,
      assignmentId: appeals.assignmentId,
      monthlyScoreId: appeals.monthlyScoreId,
      employeeId: employees.id,
      employeeCode: employees.employeeCode,
      fullName: employees.fullName,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      taskId: workPackages.id,
      taskTitle: workPackages.title,
      jobCode: jobs.code,
      assignedPoints: taskAssignments.assignedPointsSnapshot,
      currentRate: taskReviews.acceptanceRate,
      currentPoints: taskReviews.awardedPointsSnapshot,
      reviewedBy: sql<string | null>`(SELECT r.reviewed_by FROM task_reviews r WHERE r.id = ${appeals.reviewId})`,
      scoreKpi: monthlyEmployeeScores.finalKpi,
      scoreGrade: monthlyEmployeeScores.grade,
    })
    .from(appeals)
    .innerJoin(employees, eq(employees.id, appeals.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(users, eq(users.id, appeals.decidedBy))
    .leftJoin(taskAssignments, eq(taskAssignments.id, appeals.assignmentId))
    .leftJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
    .leftJoin(jobs, eq(jobs.id, workPackages.jobId))
    .leftJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId))
    .leftJoin(monthlyEmployeeScores, eq(monthlyEmployeeScores.id, appeals.monthlyScoreId));

export async function listAppeals(ctx: Ctx, q: z.output<typeof zAppealQuery>) {
  const rows = await appealSelect()
    .where(
      and(
        visibility(ctx, q.mine === "1"),
        q.month ? eq(appeals.performanceMonth, q.month) : undefined,
        q.status ? (q.status === "OPEN_ALL" ? inArray(appeals.status, OPEN_APPEAL_STATUSES) : inArray(appeals.status, ["DECIDED", "REJECTED", "RESOLVED"])) : undefined,
      ),
    )
    .orderBy(desc(appeals.createdAt))
    .limit(500);
  const now = new Date();
  const items = rows.map(({ reviewedBy, ...r }) => ({
    ...r,
    isMine: r.employeeId === ctx.user.employeeId,
    isOverdue: !!r.dueAt && r.dueAt < now && OPEN_APPEAL_STATUSES.includes(r.status),
    canDecide: isApprover(ctx.user) && reviewedBy !== ctx.user.id && r.employeeId !== ctx.user.employeeId,
  }));
  return { items, total: items.length };
}

export async function getAppeal(ctx: Ctx, id: string) {
  const found = (await listAppeals(ctx, {})).items.find((a) => a.id === id);
  if (!found) throw notFound("Khiếu nại");
  return found;
}

async function appealForUpdate(tx: Conn, id: string) {
  const [a] = await tx.select().from(appeals).where(eq(appeals.id, id)).for("update");
  if (!a) throw notFound("Khiếu nại");
  const [e] = await tx.select().from(employees).where(eq(employees.id, a.employeeId));
  let departmentId = e!.departmentId;
  let reviewer: string | null = null;
  if (a.assignmentId) {
    const [t] = await tx.select({ d: workPackages.departmentId }).from(taskAssignments).innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId)).where(eq(taskAssignments.id, a.assignmentId));
    departmentId = t!.d;
    if (a.reviewId) reviewer = (await tx.select({ r: taskReviews.reviewedBy }).from(taskReviews).where(eq(taskReviews.id, a.reviewId)))[0]!.r;
  }
  return { a, departmentId, reviewer };
}

export const zAppealAction = z.object({ action: z.enum(["RESPOND", "ACCEPT"]), text: zOptText(4000) });

/** Phụ trách giải trình (RESPOND); nhân viên chấp nhận giải trình (ACCEPT). */
export async function actOnAppeal(ctx: Ctx, id: string, input: z.output<typeof zAppealAction>) {
  return getDb().transaction(async (tx) => {
    const { a, departmentId } = await appealForUpdate(tx, id);
    const owner = a.employeeId === ctx.user.employeeId;
    if (!owner && !canReadDept(ctx.user, departmentId)) throw notFound("Khiếu nại");
    if (input.action === "RESPOND") {
      if (!canReadDept(ctx.user, departmentId) || owner) throw forbidden();
      if (a.status !== "OPEN") throw conflict("INVALID_TRANSITION", "Khiếu nại không ở trạng thái chờ giải trình.");
      if ((input.text?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Nhập nội dung giải trình.");
      await tx.update(appeals).set({ status: "RESPONDED", responseText: input.text, respondedBy: ctx.user.id, respondedAt: new Date() }).where(eq(appeals.id, id));
      await notifyEmployees(tx, [a.employeeId], { type: "APPEAL_RESPONDED", title: `Khiếu nại ${a.code} đã có giải trình`, url: "/my/appeals" });
    } else {
      if (!owner) throw forbidden("Chỉ người gửi khiếu nại được xác nhận.");
      if (a.status !== "RESPONDED") throw conflict("INVALID_TRANSITION", "Chưa có giải trình để xác nhận.");
      await tx.update(appeals).set({ status: "RESOLVED", decidedAt: new Date() }).where(eq(appeals.id, id));
    }
    await audit(tx, ctx, { entity: "appeal", entityId: id, departmentId, action: input.action, old: { status: a.status }, reason: input.text });
  });
}

export async function escalateAppeal(ctx: Ctx, id: string, reason: string) {
  return getDb().transaction(async (tx) => {
    const { a, departmentId } = await appealForUpdate(tx, id);
    if (a.employeeId !== ctx.user.employeeId) {
      if (canReadDept(ctx.user, departmentId)) throw forbidden("Chỉ người gửi khiếu nại được chuyển cấp.");
      throw notFound("Khiếu nại");
    }
    if (a.status !== "OPEN" && a.status !== "RESPONDED") throw conflict("INVALID_TRANSITION", "Khiếu nại đã chuyển cấp hoặc đã kết thúc.");
    await tx.update(appeals).set({ status: "ESCALATED", escalationReason: reason }).where(eq(appeals.id, id));
    await audit(tx, ctx, { entity: "appeal", entityId: id, departmentId, action: "ESCALATE", old: { status: a.status }, reason });
    await notifyRole(tx, "COMPANY_LEADER", { type: "APPEAL_ESCALATED", title: `Khiếu nại ${a.code} cần lãnh đạo quyết định`, url: "/appeals/manage" });
  });
}

export const zAppealDecide = z.object({ outcome: z.enum(["DECIDED", "REJECTED"]), reason: zText(5, 4000), newRate: zDecimal.nullish() });

export async function decideAppeal(ctx: Ctx, id: string, input: z.output<typeof zAppealDecide>) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, input.reason)!;
  return getDb().transaction(async (tx) => {
    const { a, departmentId, reviewer } = await appealForUpdate(tx, id);
    if (!OPEN_APPEAL_STATUSES.includes(a.status)) throw conflict("ALREADY_DECIDED", "Khiếu nại đã kết thúc.");
    assertNotSelf(ctx.user, a.employeeId);
    if (reviewer !== null && reviewer === ctx.user.id) throw forbidden("Người đã nghiệm thu không được tự quyết định khiếu nại về kết quả đó (Điều 11 quy chế).", "SELF_DECISION_DENIED");
    let newPoints: string | null = null;
    if (input.newRate != null) {
      if (input.outcome !== "DECIDED" || !a.assignmentId) throw invalid("RATE_NOT_APPLICABLE", "Chỉ điều chỉnh mức nghiệm thu khi chấp nhận khiếu nại về công việc.");
      newPoints = (await correctReviewTx(tx, ctx, a.assignmentId, input.newRate, reason, a.id)).awardedPointsSnapshot;
    }
    await tx.update(appeals).set({ status: input.outcome, decisionText: reason, decidedBy: ctx.user.id, decidedAt: new Date() }).where(eq(appeals.id, id));
    await audit(tx, ctx, { entity: "appeal", entityId: id, departmentId, action: input.outcome, old: { status: a.status }, new: { newRate: input.newRate ?? null, newPoints }, reason });
    await notifyEmployees(tx, [a.employeeId], { type: "APPEAL_DECIDED", title: `Khiếu nại ${a.code}: ${input.outcome === "DECIDED" ? "được chấp nhận" : "không được chấp nhận"}`, body: reason, url: "/my/appeals" });
    return { status: input.outcome, awardedPoints: newPoints };
  });
}

/* ---------- Ngoại lệ ---------- */
/** G tháng của một người: tính cả việc hủy do lỗi nhân viên, bỏ việc hủy khách quan. */
export async function assignedTotal(conn: Conn, employeeId: string, month: string): Promise<string> {
  const [r] = await conn
    .select({ g: sql<string>`coalesce(sum(${taskAssignments.assignedPointsSnapshot}), 0)::text` })
    .from(taskAssignments)
    .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
    .where(
      and(
        eq(taskAssignments.employeeId, employeeId),
        eq(workPackages.performanceMonth, month),
        eq(workPackages.publishState, "PUBLISHED"),
        sql`(${taskAssignments.progressStatus} <> 'DA_HUY' OR ${workPackages.cancellationKind} = 'EMPLOYEE_FAULT')`,
      ),
    );
  return r!.g;
}

export const zException = z.object({
  employeeId: z.guid(),
  performanceMonth: zMonth,
  exceptionType: z.enum(EXCEPTION_TYPES).exclude(["TASK_CANCELLED"]),
  reason: zText(10, 4000),
  proposedResolution: zOptText(2000),
});
export const zListQuery = z.object({ month: zMonth.optional(), status: z.string().max(12).optional() });

async function employeeInScope(conn: Conn, ctx: Ctx, employeeId: string) {
  const [e] = await conn.select().from(employees).where(eq(employees.id, employeeId));
  if (!e) throw notFound("Nhân sự");
  assertManageDept(ctx.user, e.departmentId);
  return e;
}

export async function createException(ctx: Ctx, input: z.output<typeof zException>) {
  return getDb().transaction(async (tx) => {
    const e = await employeeInScope(tx, ctx, input.employeeId);
    await assertPeriodsWritable(tx, null, [e.id], input.performanceMonth, true);
    const [x] = await tx.insert(kpiExceptions).values({ ...input, requestedBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "exception", entityId: x!.id, departmentId: e.departmentId, action: "CREATE", new: { employeeCode: e.employeeCode, month: input.performanceMonth, type: input.exceptionType }, reason: input.reason });
    await notifyRole(tx, "COMPANY_LEADER", { type: "EXCEPTION_OPEN", title: `Ngoại lệ chờ quyết định: ${e.fullName}, tháng ${fmtMonth(input.performanceMonth)}`, url: "/exceptions" });
    return x;
  });
}

export async function listExceptions(ctx: Ctx, q: z.output<typeof zListQuery>) {
  // Nhân viên thường không có màn hình ngoại lệ; chỉ xem phần liên quan đến mình
  const rows = await getDb()
    .select({
      x: kpiExceptions,
      employeeCode: employees.employeeCode,
      fullName: employees.fullName,
      departmentName: departments.name,
      taskTitle: workPackages.title,
      decidedByName: users.displayName,
      target: employeeMonthTargets.monthlyPoints,
      assigned: sql<string>`(SELECT coalesce(sum(a.assigned_points_snapshot),0)::text FROM task_assignments a JOIN work_packages p ON p.id = a.work_package_id
        WHERE a.employee_id = ${kpiExceptions.employeeId} AND p.performance_month = ${kpiExceptions.performanceMonth} AND p.publish_state = 'PUBLISHED'
          AND (a.progress_status <> 'DA_HUY' OR p.cancellation_kind = 'EMPLOYEE_FAULT'))`,
    })
    .from(kpiExceptions)
    .innerJoin(employees, eq(employees.id, kpiExceptions.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(workPackages, eq(workPackages.id, kpiExceptions.workPackageId))
    .leftJoin(users, eq(users.id, kpiExceptions.decidedBy))
    .leftJoin(
      employeeMonthTargets,
      and(eq(employeeMonthTargets.employeeId, kpiExceptions.employeeId), eq(employeeMonthTargets.performanceMonth, kpiExceptions.performanceMonth), eq(employeeMonthTargets.approvalState, "APPROVED")),
    )
    .where(and(visibility(ctx), q.month ? eq(kpiExceptions.performanceMonth, q.month) : undefined, q.status === "OPEN" ? eq(kpiExceptions.status, "OPEN") : undefined))
    .orderBy(sql`${kpiExceptions.status} = 'OPEN' DESC`, desc(kpiExceptions.createdAt))
    .limit(500);
  const items = rows.map(({ x, ...r }) => ({ ...x, ...r }));
  return { items, total: items.length };
}

export const zExceptionDecide = z
  .object({ approve: z.boolean(), resolution: z.enum(["KEEP_TARGET", "ADJUST_TARGET", "NOT_EVALUATED"]).optional(), newTarget: zDecimal.nullish(), reason: zText(5, 4000) })
  .refine((v) => v.resolution !== "ADJUST_TARGET" || (v.approve && v.newTarget != null), { path: ["newTarget"], message: "Nhập điểm KPI tối thiểu mới" });

export async function decideException(ctx: Ctx, id: string, input: z.output<typeof zExceptionDecide>) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, input.reason)!;
  return getDb().transaction(async (tx) => {
    const [x] = await tx.select({ x: kpiExceptions, e: employees }).from(kpiExceptions).innerJoin(employees, eq(employees.id, kpiExceptions.employeeId)).where(eq(kpiExceptions.id, id));
    if (!x) throw notFound("Ngoại lệ");
    const month = x.x.performanceMonth;
    assertNotSelf(ctx.user, x.e.id);
    await assertPeriodsWritable(tx, null, [x.e.id], month, true);
    const [cur] = await tx.select().from(kpiExceptions).where(eq(kpiExceptions.id, id)).for("update");
    if (cur!.status !== "OPEN") throw conflict("ALREADY_DECIDED", "Ngoại lệ đã được quyết định.");
    const decided = { decisionText: reason, decidedBy: ctx.user.id, decidedAt: new Date(), status: input.approve ? ("APPROVED" as const) : ("REJECTED" as const) };
    if (cur!.exceptionType === "TASK_CANCELLED") {
      // Quyết định hủy áp dụng cho cả gói việc
      await tx
        .update(kpiExceptions)
        .set({ ...decided, resolution: input.approve ? "CONFIRM_CANCEL" : "REOPEN_TASK" })
        .where(and(eq(kpiExceptions.workPackageId, cur!.workPackageId!), eq(kpiExceptions.exceptionType, "TASK_CANCELLED"), eq(kpiExceptions.status, "OPEN")));
      if (!input.approve) await reopenTx(tx, ctx, cur!.workPackageId!, undefined, reason);
    } else {
      const resolution = input.approve ? (input.resolution ?? "KEEP_TARGET") : "KEEP_TARGET";
      if (resolution === "NOT_EVALUATED") {
        if (cur!.exceptionType !== "VALID_LEAVE") throw invalid("RESOLUTION_NOT_APPLICABLE", "Chỉ áp dụng “Không đánh giá” cho ngoại lệ nghỉ hợp lệ.");
        const n = await tx.$count(taskAssignments, and(eq(taskAssignments.employeeId, x.e.id), sql`${taskAssignments.progressStatus} <> 'DA_HUY'`, sql`EXISTS (SELECT 1 FROM work_packages p WHERE p.id = ${taskAssignments.workPackageId} AND p.performance_month = ${month} AND p.publish_state = 'PUBLISHED')`));
        if (n) throw conflict("ABSENCE_WITH_TASKS", `Nhân viên còn ${n} việc trong tháng nên không phải nghỉ trọn tháng. Điều chỉnh mục tiêu hoặc chuyển giao việc trước.`);
      }
      const [t] = await tx.select().from(employeeMonthTargets).where(and(eq(employeeMonthTargets.employeeId, x.e.id), eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "APPROVED")));
      if (resolution === "ADJUST_TARGET") {
        const p = await proposeTargetTx(tx, ctx, x.e.id, month, { monthlyPoints: input.newTarget!, reason: `Theo quyết định ngoại lệ: ${reason}` });
        await approveTargetTx(tx, ctx, p.id, reason);
      }
      await tx
        .update(kpiExceptions)
        .set({ ...decided, resolution, oldTarget: t?.monthlyPoints ?? null, newTarget: resolution === "ADJUST_TARGET" ? input.newTarget! : (t?.monthlyPoints ?? null), assignedPointsAtDecision: await assignedTotal(tx, x.e.id, month) })
        .where(eq(kpiExceptions.id, id));
    }
    await audit(tx, ctx, { entity: "exception", entityId: id, departmentId: x.e.departmentId, action: input.approve ? "APPROVE" : "REJECT", new: { employeeCode: x.e.employeeCode, month, resolution: input.resolution ?? null, newTarget: input.newTarget ?? null }, reason });
    await notifyUsers(tx, [cur!.requestedBy], { type: "EXCEPTION_DECIDED", title: `Ngoại lệ của ${x.e.fullName} đã có quyết định`, url: "/exceptions" });
  });
}

/* ---------- Thưởng / phạt ---------- */
export const zAdjustment = z.object({
  employeeId: z.guid(),
  performanceMonth: zMonth,
  adjustmentKind: z.enum(["BONUS", "PENALTY"]),
  amount: zDecimal,
  reason: zText(10, 4000),
  sourceRef: zText(3, 1000),
  sourceAssignmentId: z.guid().nullish(),
});

export async function createAdjustment(ctx: Ctx, input: z.output<typeof zAdjustment>) {
  if (new Decimal(input.amount).lte(0)) throw invalid("AMOUNT_INVALID", "Số điểm phải lớn hơn 0.");
  return getDb().transaction(async (tx) => {
    const e = await employeeInScope(tx, ctx, input.employeeId);
    const policy = await policyForDisplay(tx, input.performanceMonth);
    const cap = input.adjustmentKind === "BONUS" ? policy.bonusCap : policy.penaltyCap;
    if (new Decimal(cap).isZero()) throw conflict("ADJUSTMENT_DISABLED", "Chính sách KPI của tháng này không áp dụng điểm cộng/trừ. Cần lãnh đạo phê duyệt chính sách riêng nếu muốn dùng.");
    await assertPeriodsWritable(tx, null, [e.id], input.performanceMonth, isApprover(ctx.user));
    if (input.sourceAssignmentId) {
      const [s] = await tx.select({ emp: taskAssignments.employeeId, rate: taskReviews.acceptanceRate }).from(taskAssignments).leftJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId)).where(eq(taskAssignments.id, input.sourceAssignmentId));
      if (!s || s.emp !== input.employeeId) throw invalid("SOURCE_MISMATCH", "Công việc tham chiếu không thuộc nhân viên này.");
      if (input.adjustmentKind === "PENALTY" && s.rate && new Decimal(s.rate).lt(1))
        throw conflict("DOUBLE_PENALTY", "Việc này đã bị giảm tỷ lệ nghiệm thu; không trừ điểm lần hai cho cùng lỗi.");
    }
    const [x] = await tx.insert(scoreAdjustments).values({ ...input, proposedBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "adjustment", entityId: x!.id, departmentId: e.departmentId, action: "PROPOSE", new: { employeeCode: e.employeeCode, month: input.performanceMonth, kind: input.adjustmentKind, amount: input.amount }, reason: input.reason });
    await notifyRole(tx, "COMPANY_LEADER", { type: "ADJUSTMENT_PROPOSED", title: `Đề nghị ${input.adjustmentKind === "BONUS" ? "cộng" : "trừ"} điểm KPI: ${e.fullName}`, url: "/exceptions?tab=adjustments" });
    return x;
  });
}

export async function listAdjustments(ctx: Ctx, q: z.output<typeof zListQuery>) {
  const scoped = isApprover(ctx.user) || hasRole(ctx.user, "DEPARTMENT_MANAGER");
  const rows = await getDb()
    .select({ x: scoreAdjustments, employeeCode: employees.employeeCode, fullName: employees.fullName, departmentName: departments.name, approvedByName: users.displayName })
    .from(scoreAdjustments)
    .innerJoin(employees, eq(employees.id, scoreAdjustments.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(users, eq(users.id, scoreAdjustments.approvedBy))
    .where(
      and(
        visibility(ctx),
        q.month ? eq(scoreAdjustments.performanceMonth, q.month) : undefined,
        // Nhân viên chỉ thấy khoản đã được duyệt (đã công bố)
        scoped ? (q.status === "PROPOSED" ? eq(scoreAdjustments.status, "PROPOSED") : undefined) : eq(scoreAdjustments.status, "APPROVED"),
      ),
    )
    .orderBy(sql`${scoreAdjustments.status} = 'PROPOSED' DESC`, desc(scoreAdjustments.createdAt))
    .limit(500);
  const items = rows.map(({ x, ...r }) => ({ ...x, ...r }));
  return { items, total: items.length };
}

export const zAdjustmentDecide = z.object({ approve: z.boolean().default(true), reason: zOptText(2000) });

export async function decideAdjustment(ctx: Ctx, id: string, input: z.output<typeof zAdjustmentDecide>) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, input.reason);
  if (!input.approve && !reason) throw invalid("REASON_REQUIRED", "Từ chối phải ghi lý do.");
  return getDb().transaction(async (tx) => {
    const [r] = await tx.select({ x: scoreAdjustments, e: employees }).from(scoreAdjustments).innerJoin(employees, eq(employees.id, scoreAdjustments.employeeId)).where(eq(scoreAdjustments.id, id));
    if (!r) throw notFound("Khoản điều chỉnh");
    assertNotSelf(ctx.user, r.e.id);
    await assertPeriodsWritable(tx, null, [r.e.id], r.x.performanceMonth, true);
    const [done] = await tx
      .update(scoreAdjustments)
      .set({ status: input.approve ? "APPROVED" : "REJECTED", decisionNote: reason, approvedBy: ctx.user.id, approvedAt: new Date() })
      .where(and(eq(scoreAdjustments.id, id), eq(scoreAdjustments.status, "PROPOSED")))
      .returning();
    if (!done) throw conflict("ALREADY_DECIDED", "Khoản điều chỉnh đã được xử lý.");
    await audit(tx, ctx, { entity: "adjustment", entityId: id, departmentId: r.e.departmentId, action: input.approve ? "APPROVE" : "REJECT", new: { employeeCode: r.e.employeeCode, month: r.x.performanceMonth, kind: r.x.adjustmentKind, amount: r.x.amount }, reason });
    if (input.approve) await notifyEmployees(tx, [r.e.id], { type: "ADJUSTMENT_APPROVED", title: `${r.x.adjustmentKind === "BONUS" ? "Cộng" : "Trừ"} điểm KPI tháng ${fmtMonth(r.x.performanceMonth)}`, body: r.x.reason, url: "/my/kpi" });
  });
}

