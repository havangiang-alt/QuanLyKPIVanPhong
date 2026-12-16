/** Tổng hợp KPI tháng, trình duyệt, khóa kỳ và bản hiệu chỉnh. */
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  appeals,
  departments,
  employeeMonthTargets,
  employees,
  groupMemberships,
  jobs,
  jobVersions,
  kpiExceptions,
  monthlyEmployeeScores,
  monthlyReports,
  reportExports,
  scoreAdjustments,
  taskAssignments,
  taskReviews,
  taskScoreLedger,
  users,
  workPackages,
} from "@/db/schema";
import { type EvaluationStatus, OPEN_APPEAL_STATUSES } from "@/domain/constants";
import { fmtMonth } from "@/lib/labels";
import { Decimal, type Grade, monthKpi, sumDec } from "@/domain/kpi";
import { vnMonth } from "@/domain/time";
import { env } from "@/lib/env";
import { conflict, invalid, notFound } from "@/lib/errors";
import { zMonth, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers, notifyRole } from "../audit";
import { approvalReason, assertApprover, assertManageDept, assertReadDept, canReadDept, readableDeptIds } from "../authz";
import { type Ctx, sha256 } from "../session";
import { departmentOn, departmentsOfMonth, getSettings, lockPeriod, monthEnd, periodState } from "./period";
import { effectiveGrades, policyForDisplay, policyParams } from "./policy";

export interface Blocker {
  code: string;
  message: string;
  employeeId?: string;
  employeeCode?: string;
  link?: string;
}

export interface ScoreTask {
  taskId: string;
  assignmentId: string;
  jobCode: string;
  jobName: string;
  jobVersion: number;
  title: string;
  scopeKey: string | null;
  unit: string;
  complexity: number;
  pointFactor: string;
  unitQuantity: string;
  scaleFactor: string;
  allocationShare: string;
  rate: string | null;
  /** Nhóm phát sinh công việc; có thể khác nhóm của nhân viên khi phối hợp liên nhóm */
  departmentCode?: string;
  acceptanceMode?: string | null;
  submittedLate?: boolean;
  assignedPoints: string;
  awardedPoints: string | null;
  status: string;
  cancellationKind: string | null;
  reviewer: string | null;
  reviewedAt: string | null;
  dueAt: string;
}

export interface ScoreRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  jobTitle: string;
  target: string | null;
  taskCount: number;
  pendingCount: number;
  assignedPoints: string;
  awardedPoints: string;
  rawRate: string | null;
  bonus: string;
  penalty: string;
  kpi: string | null;
  /** null = chưa đủ căn cứ xếp loại */
  grade: Grade | null;
  /** Bản báo cáo khóa trước nâng cấp không có trường này = EVALUATED */
  evaluation?: EvaluationStatus;
  /** Chỉ có khi nhân viên chuyển nhóm trong tháng */
  groupSlices?: { departmentCode: string; departmentName: string; from: string; to: string; assignedPoints: string; awardedPoints: string }[];
  openAppeals: number;
  openExceptions: number;
  exceptionNote: string | null;
  blocked: boolean;
  tasks: ScoreTask[];
  adjustments: { kind: string; amount: string; reason: string; sourceRef: string; approvedBy: string | null }[];
  exceptions: { type: string; status: string; resolution: string | null; reason: string; decision: string | null; oldTarget: string | null; newTarget: string | null; decidedBy: string | null }[];
}

export interface MonthSheet {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  month: string;
  policy: { id: string; code: string; versionNo: number; approved: boolean; pointFactor: string; aMin: string; bMin: string; bonusCap: string; penaltyCap: string; scaleFactors: string[]; acceptanceRates: string[]; effectiveFromMonth: string | null; calcMode?: string; gradeVersion?: number | null };
  rows: ScoreRow[];
  blockers: Blocker[];
  warnings: string[];
  totals: { employees: number; notReady: number; missingTarget: number; pendingTasks: number; openAppeals: number; A: number; B: number; C: number };
}

/** JSON có thứ tự khóa cố định để băm ổn định (jsonb không giữ thứ tự khóa). */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonicalJson(x)}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}
export const sheetHash = (s: MonthSheet) => sha256(canonicalJson(s));

export async function computeMonth(conn: Conn, departmentId: string, month: string): Promise<MonthSheet> {
  const [dept] = await conn.select().from(departments).where(eq(departments.id, departmentId));
  if (!dept) throw notFound("Bộ phận");
  const [policy, settings, all, lockedHere, lockedElsewhere, memberships, deptList] = await Promise.all([
    policyForDisplay(conn, month),
    getSettings(conn),
    conn.select().from(employees).orderBy(employees.employeeCode),
    lockedEmployees(conn, month, eq(monthlyReports.departmentId, departmentId)),
    lockedEmployees(conn, month, ne(monthlyReports.departmentId, departmentId)),
    conn.select().from(groupMemberships).orderBy(asc(groupMemberships.effectiveFrom)),
    conn.select().from(departments),
  ]);
  const kpi7 = policy.calcMode === "KPI7";
  const grades = await effectiveGrades(conn, departmentId, month, policy);
  const params = { ...policyParams(policy), aMin: grades.aMin, bMin: grades.bMin };
  const [firstDay, lastDay] = [`${month}-01`, monthEnd(month)];
  const groupsOf = (id: string) => memberships.filter((m) => m.employeeId === id);

  // Điểm tính theo người–tháng trên mọi gói việc; người đã khóa KPI ở bộ phận khác không tính lại
  const candidates = all.filter((e) => (departmentOn(groupsOf(e.id), lastDay, e.departmentId) === departmentId || lockedHere.includes(e.id)) && !lockedElsewhere.includes(e.id));
  const ids = candidates.map((e) => e.id);
  const none = !ids.length;
  const [tasks, targets, adjustments, exceptions, openAppeals, drafts, ledger] = await Promise.all([
    none
      ? []
      : conn
          .select({ a: taskAssignments, p: workPackages, jobCode: jobs.code, v: jobVersions, r: taskReviews, reviewer: users.displayName })
          .from(taskAssignments)
          .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
          .innerJoin(jobs, eq(jobs.id, workPackages.jobId))
          .innerJoin(jobVersions, eq(jobVersions.id, workPackages.jobVersionId))
          .leftJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId))
          .leftJoin(users, eq(users.id, taskReviews.reviewedBy))
          .where(and(inArray(taskAssignments.employeeId, ids), eq(workPackages.performanceMonth, month), eq(workPackages.publishState, "PUBLISHED")))
          .orderBy(workPackages.dueAt, taskAssignments.id),
    conn.select().from(employeeMonthTargets).where(and(eq(employeeMonthTargets.performanceMonth, month), inArray(employeeMonthTargets.approvalState, ["APPROVED", "PROPOSED"]))),
    conn.select({ x: scoreAdjustments, by: users.displayName }).from(scoreAdjustments).leftJoin(users, eq(users.id, scoreAdjustments.approvedBy)).where(eq(scoreAdjustments.performanceMonth, month)).orderBy(scoreAdjustments.createdAt),
    conn.select({ x: kpiExceptions, by: users.displayName }).from(kpiExceptions).leftJoin(users, eq(users.id, kpiExceptions.decidedBy)).where(eq(kpiExceptions.performanceMonth, month)).orderBy(kpiExceptions.createdAt),
    conn.select({ employeeId: appeals.employeeId }).from(appeals).where(and(eq(appeals.performanceMonth, month), inArray(appeals.status, OPEN_APPEAL_STATUSES))),
    conn.$count(workPackages, and(eq(workPackages.departmentId, departmentId), eq(workPackages.performanceMonth, month), eq(workPackages.publishState, "DRAFT"))),
    none
      ? []
      : conn
          .select({ employeeId: taskScoreLedger.employeeId, sum: sql<string>`sum(${taskScoreLedger.delta})::text` })
          .from(taskScoreLedger)
          .where(and(inArray(taskScoreLedger.employeeId, ids), eq(taskScoreLedger.performanceMonth, month)))
          .groupBy(taskScoreLedger.employeeId),
  ]);

  const blockers: Blocker[] = [];
  const warnings: string[] = [];
  if (!policy.approved) blockers.push({ code: "UNAPPROVED_POLICY", message: "Chính sách KPI của kỳ chưa được phê duyệt.", link: "/admin/kpi-settings" });
  if (!settings.pilotStartMonth) blockers.push({ code: "PILOT_START_NOT_SET", message: "Chưa chốt tháng bắt đầu chạy thử (BLOCK-04).", link: "/setup/checklist" });
  else if (month < settings.pilotStartMonth) blockers.push({ code: "BEFORE_PILOT_START", message: `Kỳ ${month} trước tháng bắt đầu chạy thử ${settings.pilotStartMonth}.`, link: "/setup/checklist" });
  if (!settings.monthRuleConfirmed) blockers.push({ code: "MONTH_RULE_NOT_CONFIRMED", message: "Chưa chốt nguyên tắc ghi kỳ cho việc giao nhau qua hai tháng (BLOCK-06).", link: "/setup/checklist" });
  if (drafts) warnings.push(`Còn ${drafts} việc nháp thuộc kỳ này chưa công bố (không tính điểm).`);
  if (month >= vnMonth()) warnings.push("Tháng chưa kết thúc: số liệu có thể còn thay đổi.");

  const rows: ScoreRow[] = [];
  for (const e of candidates) {
    const mine = tasks.filter((t) => t.a.employeeId === e.id);
    const myTargets = targets.filter((t) => t.employeeId === e.id);
    const target = myTargets.find((t) => t.approvalState === "APPROVED");
    const absent = exceptions.some((x) => x.x.employeeId === e.id && x.x.status === "APPROVED" && x.x.resolution === "NOT_EVALUATED");
    const isPrior = lockedHere.includes(e.id);
    if (!mine.length && !isPrior && !absent) {
      if (e.employmentStatus === "INACTIVE") continue;
      // Hồ sơ tạo sau khi kỳ kết thúc và không có dữ liệu trong kỳ: chưa thuộc kỳ này
      if (!myTargets.length && vnMonth(e.createdAt) > month) continue;
      if (e.employmentStatus === "LEAVE") {
        warnings.push(`${e.employeeCode} – ${e.fullName}: đang nghỉ, không có việc trong kỳ nên không đưa vào bảng.`);
        continue;
      }
    }
    const before = blockers.length;
    const block = (code: string, message: string, link?: string) => blockers.push({ code, message: `${e.employeeCode} – ${e.fullName}: ${message}`, employeeId: e.id, employeeCode: e.employeeCode, link });

    const list: ScoreTask[] = mine.map(({ a, p, jobCode, v, r, reviewer }) => ({
      taskId: p.id,
      assignmentId: a.id,
      jobCode,
      jobName: v.name,
      jobVersion: v.versionNo,
      title: p.title,
      scopeKey: p.scopeKey,
      unit: p.unitSnapshot,
      complexity: p.complexitySnapshot,
      pointFactor: p.pointFactorSnapshot,
      unitQuantity: p.unitQuantity,
      scaleFactor: p.scaleFactor,
      allocationShare: a.allocationShare,
      rate: r?.acceptanceRate ?? null,
      departmentCode: deptList.find((d) => d.id === p.departmentId)!.code,
      acceptanceMode: r?.mode ?? null,
      submittedLate: !p.backfillReason && !!a.submittedAt && a.submittedAt > p.dueAt,
      assignedPoints: a.assignedPointsSnapshot,
      awardedPoints: a.progressStatus === "DA_NGHIEM_THU" ? r!.awardedPointsSnapshot : null,
      status: a.progressStatus,
      cancellationKind: p.cancellationKind,
      reviewer: reviewer ?? null,
      reviewedAt: r?.reviewedAt.toISOString() ?? null,
      dueAt: p.dueAt.toISOString(),
    }));
    const counted = list.filter((t) => t.status !== "DA_HUY" || t.cancellationKind === "EMPLOYEE_FAULT");
    const G = sumDec(counted.map((t) => t.assignedPoints));
    const A = sumDec(list.map((t) => t.awardedPoints ?? "0"));
    const pending = list.filter((t) => t.status !== "DA_NGHIEM_THU" && t.status !== "DA_HUY").length;
    const myAdj = adjustments.filter((x) => x.x.employeeId === e.id);
    const approvedAdj = myAdj.filter((x) => x.x.status === "APPROVED");
    const sumOf = (k: string) => sumDec(approvedAdj.filter((x) => x.x.adjustmentKind === k).map((x) => x.x.amount));
    const myEx = exceptions.filter((x) => x.x.employeeId === e.id);
    const openEx = myEx.filter((x) => x.x.status === "OPEN").length;
    const appealCount = openAppeals.filter((x) => x.employeeId === e.id).length;

    if (absent && counted.length) block("ABSENCE_WITH_TASKS", "đã quyết định không đánh giá do nghỉ trọn tháng nhưng vẫn có việc trong kỳ.", "/exceptions");
    const ledgerSum = ledger.find((x) => x.employeeId === e.id)?.sum ?? "0";
    if (!A.eq(ledgerSum)) block("LEDGER_MISMATCH", `tổng sổ điểm ${ledgerSum} khác điểm nghiệm thu ${A.toFixed(6)}; cần quản trị kiểm tra.`);
    if (!target && !absent) block("TARGET_NOT_APPROVED", "chưa có điểm KPI tối thiểu được duyệt.", "/admin/kpi-targets");
    if (myTargets.some((t) => t.approvalState === "PROPOSED")) block("TARGET_PENDING", "có đề xuất điểm KPI tối thiểu đang chờ duyệt.", "/admin/kpi-targets");
    if (pending) block("TASK_NOT_REVIEWED", `còn ${pending} việc chưa nghiệm thu.`, "/reviews/queue");
    if (mine.some((t) => t.v.approvalState === "DRAFT" || t.v.approvalState === "PROPOSED" || t.v.approvalState === "REJECTED")) block("UNAPPROVED_CATALOG_JOB", "có việc dùng mã chưa được duyệt.", "/catalog");
    if (appealCount) block("OPEN_APPEAL", `còn ${appealCount} khiếu nại chưa xử lý.`, "/appeals/manage");
    if (openEx) block("OPEN_EXCEPTION", `còn ${openEx} ngoại lệ chờ quyết định.`, "/exceptions");
    if (myAdj.some((x) => x.x.status === "PROPOSED")) block("ADJUSTMENT_PENDING", "có khoản cộng/trừ điểm chờ duyệt.", "/exceptions?tab=adjustments");

    // Điều 11 quy chế: điểm giao thấp hơn mục tiêu phải có quyết định ngoại lệ trước khi xếp loại
    const settled = myEx.some((x) => x.x.status !== "OPEN" && x.x.exceptionType !== "TASK_CANCELLED" && x.x.assignedPointsAtDecision !== null && G.gte(x.x.assignedPointsAtDecision));
    const below = !!target && G.lt(target.monthlyPoints) && !settled;
    // Quy tắc 7 nhóm: thiếu việc không tự đổi điểm hay mục tiêu, chỉ nhắc trưởng phòng xem xét đề xuất điều chỉnh
    if (below && kpi7) warnings.push(`${e.employeeCode} – ${e.fullName}: điểm giao ${G.toDecimalPlaces(2)} thấp hơn mục tiêu ${new Decimal(target!.monthlyPoints).toDecimalPlaces(2)}. Nếu thiếu việc khách quan, lập ngoại lệ để lãnh đạo xem xét mục tiêu.`);
    const shortage = below && !kpi7;
    if (shortage && !openEx)
      block("WORKLOAD_BELOW_TARGET", `điểm giao ${G.toDecimalPlaces(2)} thấp hơn mục tiêu ${new Decimal(target!.monthlyPoints).toDecimalPlaces(2)}; cần lập ngoại lệ để lãnh đạo quyết định.`, "/exceptions");

    const result = target && !absent ? monthKpi({ awarded: A, target: target.monthlyPoints, bonus: sumOf("BONUS"), penalty: sumOf("PENALTY") }, params) : null;
    const slices = groupsOf(e.id).filter((m) => m.effectiveFrom <= lastDay && (!m.effectiveUntil || m.effectiveUntil >= firstDay));
    // Mỗi việc thuộc đúng một khoảng theo tuần giao, nên cộng các khoảng luôn bằng tổng tháng
    const sliceOf = (t: (typeof mine)[number]) => {
      const day = t.p.workWeekStart;
      return slices.filter((m) => m.effectiveFrom <= day).at(-1) ?? slices[0];
    };
    const gradable = !!result && policy.approved && !shortage && !openEx && !appealCount;
    rows.push({
      employeeId: e.id,
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      jobTitle: e.jobTitle,
      target: target?.monthlyPoints ?? null,
      taskCount: counted.length,
      pendingCount: pending,
      assignedPoints: G.toFixed(6),
      awardedPoints: A.toFixed(6),
      // Cắt bớt thay vì làm tròn lên để số lưu không vượt ngưỡng xếp loại
      rawRate: result?.raw.toFixed(12, Decimal.ROUND_DOWN) ?? null,
      bonus: (result?.bonusApplied ?? sumOf("BONUS")).toFixed(3),
      penalty: (result?.penaltyApplied ?? sumOf("PENALTY")).toFixed(3),
      kpi: result?.score.toFixed(12, Decimal.ROUND_DOWN) ?? null,
      grade: gradable ? result.grade : null,
      evaluation: absent ? "NOT_EVALUATED_VALID_ABSENCE" : "EVALUATED",
      groupSlices:
        slices.length > 1
          ? slices.map((m) => {
              const part = list.filter((_, i) => sliceOf(mine[i]!) === m);
              const d = deptList.find((x) => x.id === m.departmentId)!;
              return {
                departmentCode: d.code,
                departmentName: d.name,
                from: m.effectiveFrom > firstDay ? m.effectiveFrom : firstDay,
                to: m.effectiveUntil && m.effectiveUntil < lastDay ? m.effectiveUntil : lastDay,
                assignedPoints: sumDec(part.filter((t) => counted.includes(t)).map((t) => t.assignedPoints)).toFixed(6),
                awardedPoints: sumDec(part.map((t) => t.awardedPoints ?? "0")).toFixed(6),
              };
            })
          : undefined,
      openAppeals: appealCount,
      openExceptions: openEx,
      exceptionNote: myEx.filter((x) => x.x.status !== "OPEN").map((x) => x.x.decisionText).join("; ") || null,
      blocked: blockers.length > before,
      tasks: list,
      adjustments: approvedAdj.map((x) => ({ kind: x.x.adjustmentKind, amount: x.x.amount, reason: x.x.reason, sourceRef: x.x.sourceRef, approvedBy: x.by })),
      exceptions: myEx.map((x) => ({ type: x.x.exceptionType, status: x.x.status, resolution: x.x.resolution, reason: x.x.reason, decision: x.x.decisionText, oldTarget: x.x.oldTarget, newTarget: x.x.newTarget, decidedBy: x.by })),
    });
  }
  if (!rows.length) blockers.push({ code: "NO_EMPLOYEES", message: "Bộ phận không có nhân sự trong kỳ." });
  const count = (g: Grade) => rows.filter((r) => r.grade === g).length;
  return {
    departmentId,
    departmentCode: dept.code,
    departmentName: dept.name,
    month,
    policy: { id: policy.id, code: policy.policyCode, versionNo: policy.versionNo, approved: policy.approved, effectiveFromMonth: policy.effectiveFromMonth, calcMode: policy.calcMode, gradeVersion: grades.gradeVersion, ...params },
    rows,
    blockers,
    warnings,
    totals: {
      employees: rows.length,
      notReady: rows.filter((r) => r.blocked).length,
      missingTarget: rows.filter((r) => !r.target && r.evaluation !== "NOT_EVALUATED_VALID_ABSENCE").length,
      pendingTasks: rows.reduce((n, r) => n + r.pendingCount, 0),
      openAppeals: rows.reduce((n, r) => n + r.openAppeals, 0),
      A: count("A"),
      B: count("B"),
      C: count("C"),
    },
  };
}

async function lockedEmployees(conn: Conn, month: string, where: ReturnType<typeof eq>) {
  const rows = await conn
    .select({ id: monthlyEmployeeScores.employeeId })
    .from(monthlyEmployeeScores)
    .innerJoin(monthlyReports, eq(monthlyReports.id, monthlyEmployeeScores.reportVersionId))
    .where(and(eq(monthlyReports.performanceMonth, month), eq(monthlyReports.status, "LOCKED"), where));
  return rows.map((r) => r.id);
}

/* ---------- API ---------- */
export const zPreviewQuery = z.object({ departmentId: z.guid(), month: zMonth });

export async function previewMonth(ctx: Ctx, departmentId: string, month: string) {
  assertReadDept(ctx.user, departmentId);
  const db = getDb();
  const [sheet, state] = await Promise.all([computeMonth(db, departmentId, month), periodState(db, departmentId, month)]);
  const id = state.working?.id ?? state.lockedReport?.id;
  return { ...sheet, hash: sheetHash(sheet), period: state, report: id ? await reportMeta(db, id) : null, forecast: state.isLocked ? [] : forecast(sheet) };
}

/** DỰ BÁO, không phải kết quả: chỉ điểm đã đạt / thêm việc chờ nghiệm thu / thêm toàn bộ việc đang mở, giả định đạt 100%. */
export function forecast(sheet: MonthSheet) {
  return sheet.rows
    .filter((r) => r.target)
    .map((r) => {
      const sum = (s: string[]) => sumDec(r.tasks.filter((t) => s.includes(t.status)).map((t) => t.assignedPoints));
      const earned = new Decimal(r.awardedPoints);
      const pending = earned.add(sum(["CHO_NGHIEM_THU"]));
      const all = pending.add(sum(["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "CHO_XU_LY", "TAM_DUNG"]));
      const rate = (x: InstanceType<typeof Decimal>) => x.mul(100).div(r.target!).toFixed(4, Decimal.ROUND_DOWN);
      return { employeeId: r.employeeId, earnedOnly: rate(earned), withPending: rate(pending), withAll: rate(all) };
    });
}

async function reportMeta(conn: Conn, id: string) {
  const name = (col: AnyPgColumn) => sql<string | null>`(SELECT display_name FROM app_users u WHERE u.id = ${col})`;
  const [r] = await conn
    .select({
      id: monthlyReports.id,
      reportCode: monthlyReports.reportCode,
      departmentId: monthlyReports.departmentId,
      departmentName: departments.name,
      departmentCode: departments.code,
      performanceMonth: monthlyReports.performanceMonth,
      reportVersion: monthlyReports.reportVersion,
      status: monthlyReports.status,
      managerNote: monthlyReports.managerNote,
      employeeNotes: monthlyReports.employeeNotes,
      submittedBy: name(monthlyReports.submittedBy),
      submittedAt: monthlyReports.submittedAt,
      returnedBy: name(monthlyReports.returnedBy),
      returnedAt: monthlyReports.returnedAt,
      returnReason: monthlyReports.returnReason,
      approvedBy: name(monthlyReports.approvedBy),
      approvedAt: monthlyReports.approvedAt,
      approvalNote: monthlyReports.approvalNote,
      lockedAt: monthlyReports.lockedAt,
      replacesReportId: monthlyReports.replacesReportId,
      revisionReason: monthlyReports.revisionReason,
      sha256: monthlyReports.reportSha256,
      createdAt: monthlyReports.createdAt,
    })
    .from(monthlyReports)
    .innerJoin(departments, eq(departments.id, monthlyReports.departmentId))
    .where(eq(monthlyReports.id, id));
  return r ?? null;
}
export type ReportMeta = NonNullable<Awaited<ReturnType<typeof reportMeta>>>;

export const zReportCreate = z.object({
  departmentId: z.guid(),
  month: zMonth,
  managerNote: zOptText(4000),
  employeeNotes: z.record(z.guid(), z.string().trim().max(1000)).default({}),
});
export const zReportPatch = zReportCreate.pick({ managerNote: true, employeeNotes: true });

const reportCode = (dept: string, month: string, v: number) => `${env.isDemo ? "DEMO-" : ""}KPI-${month.replace("-", "")}-${dept}-v${String(v).padStart(2, "0")}`;

export async function createReport(ctx: Ctx, input: z.output<typeof zReportCreate>) {
  assertManageDept(ctx.user, input.departmentId);
  return getDb().transaction(async (tx) => {
    await lockPeriod(tx, input.departmentId, input.month);
    const s = await periodState(tx, input.departmentId, input.month);
    if (s.working) throw conflict("REPORT_EXISTS", "Đã có bảng tổng hợp đang xử lý cho kỳ này.", [{ id: s.working.id }]);
    if (s.lockedReport) throw conflict("PERIOD_LOCKED", "Kỳ đã khóa. Lãnh đạo lập bản hiệu chỉnh nếu cần thay đổi.");
    const [dept] = await tx.select().from(departments).where(eq(departments.id, input.departmentId));
    if (!dept) throw notFound("Bộ phận");
    const [r] = await tx
      .insert(monthlyReports)
      .values({ reportCode: reportCode(dept.code, input.month, 1), departmentId: dept.id, performanceMonth: input.month, reportVersion: 1, managerNote: input.managerNote, employeeNotes: input.employeeNotes, createdBy: ctx.user.id })
      .returning();
    await audit(tx, ctx, { entity: "monthly_report", entityId: r!.id, departmentId: dept.id, action: "CREATE", new: { reportCode: r!.reportCode } });
    return { id: r!.id, reportCode: r!.reportCode, status: r!.status };
  });
}

async function reportForUpdate(tx: Conn, ctx: Ctx, id: string) {
  const [first] = await tx.select().from(monthlyReports).where(eq(monthlyReports.id, id));
  if (!first || !canReadDept(ctx.user, first.departmentId)) throw notFound("Bảng KPI tháng");
  await lockPeriod(tx, first.departmentId, first.performanceMonth);
  const [r] = await tx.select().from(monthlyReports).where(eq(monthlyReports.id, id)).for("update");
  return r!;
}

export async function updateReport(ctx: Ctx, id: string, input: z.output<typeof zReportPatch>) {
  return getDb().transaction(async (tx) => {
    const r = await reportForUpdate(tx, ctx, id);
    if (r.status !== "DRAFT" && r.status !== "RETURNED") throw conflict("INVALID_TRANSITION", "Chỉ sửa nhận xét khi bảng ở trạng thái nháp hoặc bị trả lại.");
    await tx.update(monthlyReports).set(input).where(eq(monthlyReports.id, id));
    await audit(tx, ctx, { entity: "monthly_report", entityId: id, departmentId: r.departmentId, action: "UPDATE_NOTES", old: { managerNote: r.managerNote }, new: { managerNote: input.managerNote } });
  });
}

export async function submitReport(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const r = await reportForUpdate(tx, ctx, id);
    if (r.status !== "DRAFT" && r.status !== "RETURNED") throw conflict("INVALID_TRANSITION", "Bảng không ở trạng thái có thể trình duyệt.");
    const sheet = await computeMonth(tx, r.departmentId, r.performanceMonth);
    await tx.update(monthlyReports).set({ status: "SUBMITTED", submittedBy: ctx.user.id, submittedAt: new Date(), returnReason: null }).where(eq(monthlyReports.id, id));
    await audit(tx, ctx, { entity: "monthly_report", entityId: id, departmentId: r.departmentId, action: "SUBMIT", old: { status: r.status }, new: { reportCode: r.reportCode, blockers: sheet.blockers.length, totals: sheet.totals } });
    await notifyRole(tx, "COMPANY_LEADER", { type: "REPORT_SUBMITTED", title: `Chờ duyệt KPI: ${sheet.departmentName} tháng ${fmtMonth(r.performanceMonth)}`, url: "/monthly/approval" });
    return { status: "SUBMITTED", blockers: sheet.blockers };
  });
}

export async function returnReport(ctx: Ctx, id: string, rawReason: string) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason)!;
  return getDb().transaction(async (tx) => {
    const r = await reportForUpdate(tx, ctx, id);
    if (r.status !== "SUBMITTED") throw conflict("INVALID_TRANSITION", "Chỉ trả lại bảng đang chờ duyệt.");
    await tx.update(monthlyReports).set({ status: "RETURNED", returnedBy: ctx.user.id, returnedAt: new Date(), returnReason: reason }).where(eq(monthlyReports.id, id));
    await audit(tx, ctx, { entity: "monthly_report", entityId: id, departmentId: r.departmentId, action: "RETURN", reason });
    await notifyManagers(tx, r.departmentId, { type: "REPORT_RETURNED", title: `Bảng KPI tháng ${fmtMonth(r.performanceMonth)} bị trả lại`, body: reason, url: "/monthly/department" });
  });
}

export interface ReportPayload {
  reportCode: string;
  reportVersion: number;
  mode: "OFFICIAL" | "DEMO";
  companyName: string | null;
  preparedBy: string;
  preparedAt: string;
  approvedBy: string;
  approvedAt: string;
  approvalNote: string | null;
  managerNote: string | null;
  employeeNotes: Record<string, string>;
  replacesReportCode: string | null;
  revisionReason: string | null;
  sheet: MonthSheet;
}

export const zApproveLock = z.object({ expectedHash: z.string().length(64, "Thiếu mã kiểm tra dữ liệu đang xem"), note: zOptText(2000) });

export async function approveLock(ctx: Ctx, id: string, input: z.output<typeof zApproveLock>) {
  assertApprover(ctx.user);
  const note = approvalReason(ctx.user, input.note);
  return getDb().transaction(async (tx) => {
    const r = await reportForUpdate(tx, ctx, id);
    if (r.status !== "SUBMITTED") throw conflict("INVALID_TRANSITION", "Chỉ phê duyệt bảng đã được phụ trách trình.");
    const sheet = await computeMonth(tx, r.departmentId, r.performanceMonth);
    if (sheet.blockers.length) throw conflict("MONTH_NOT_READY", "Chưa thể phê duyệt KPI chính thức.", sheet.blockers.map((b) => ({ reason: b.code, message: b.message, employeeCode: b.employeeCode, departmentCode: sheet.departmentCode })));
    if (sheetHash(sheet) !== input.expectedHash) throw conflict("STALE_VERSION", "Số liệu đã thay đổi so với bản đang xem. Tải lại và kiểm tra trước khi duyệt.");
    const now = new Date();
    const [preparer] = await tx.select({ n: users.displayName }).from(users).where(eq(users.id, r.submittedBy!));
    const [prior] = r.replacesReportId ? await tx.select().from(monthlyReports).where(eq(monthlyReports.id, r.replacesReportId)) : [];
    const payload: ReportPayload = {
      reportCode: r.reportCode,
      reportVersion: r.reportVersion,
      mode: env.isDemo ? "DEMO" : "OFFICIAL",
      companyName: (await getSettings(tx)).companyName,
      preparedBy: preparer!.n,
      preparedAt: r.submittedAt!.toISOString(),
      approvedBy: ctx.user.displayName,
      approvedAt: now.toISOString(),
      approvalNote: note,
      managerNote: r.managerNote,
      employeeNotes: r.employeeNotes,
      replacesReportCode: prior?.reportCode ?? null,
      revisionReason: r.revisionReason,
      sheet,
    };
    const hash = sha256(canonicalJson(payload));
    if (prior) await tx.update(monthlyReports).set({ status: "SUPERSEDED" }).where(eq(monthlyReports.id, prior.id));
    await tx
      .update(monthlyReports)
      .set({ status: "LOCKED", policyId: sheet.policy.id, approvedBy: ctx.user.id, approvedAt: now, approvalNote: note, lockedAt: now, reportPayload: payload, reportSha256: hash })
      .where(eq(monthlyReports.id, id));
    await tx.insert(monthlyEmployeeScores).values(
      sheet.rows.map((x) => ({
        reportVersionId: id,
        employeeId: x.employeeId,
        targetSnapshot: x.target,
        evaluationStatus: x.evaluation ?? "EVALUATED",
        assignedPoints: x.assignedPoints,
        awardedPoints: x.awardedPoints,
        bonusPoints: x.bonus,
        penaltyPoints: x.penalty,
        finalKpi: x.kpi,
        grade: x.grade,
        policyThresholdsSnapshot: { aMin: sheet.policy.aMin, bMin: sheet.policy.bMin, policyVersion: sheet.policy.versionNo },
        detailsSnapshot: { tasks: x.tasks, adjustments: x.adjustments, exceptions: x.exceptions, jobTitle: x.jobTitle, groupSlices: x.groupSlices ?? null },
      })),
    );
    await audit(tx, ctx, { entity: "monthly_report", entityId: id, departmentId: r.departmentId, action: "APPROVE_LOCK", new: { reportCode: r.reportCode, sha256: hash, totals: sheet.totals }, reason: note });
    await notifyEmployees(tx, sheet.rows.map((x) => x.employeeId), { type: "KPI_PUBLISHED", title: `Kết quả KPI tháng ${fmtMonth(r.performanceMonth)} đã được phê duyệt`, url: "/my/kpi", dedupeKey: `kpi:${id}` });
    await notifyRole(tx, "ACCOUNTANT", { type: "REPORT_OFFICIAL", priority: "IMPORTANT", title: `${prior ? `Bản thay thế ${prior.reportCode}` : "Báo cáo KPI chính thức"}: ${r.reportCode}`, body: "Cần xác nhận tiếp nhận.", url: "/accounting", dedupeKey: `official:${id}` });
    await notifyManagers(tx, r.departmentId, { type: "REPORT_LOCKED", title: `KPI tháng ${fmtMonth(r.performanceMonth)} đã khóa: ${r.reportCode}`, url: `/monthly/reports/${id}` });
    return { id, reportCode: r.reportCode, status: "LOCKED", sha256: hash };
  });
}

/** Mở khóa có kiểm soát: lập phiên bản N+1, bản cũ vẫn hiện hành đến khi bản mới được khóa. */
export async function createRevision(ctx: Ctx, id: string, rawReason: string) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason)!;
  return getDb().transaction(async (tx) => {
    const r = await reportForUpdate(tx, ctx, id);
    if (r.status !== "LOCKED") throw conflict("INVALID_TRANSITION", "Chỉ hiệu chỉnh bản đang khóa hiện hành.");
    const s = await periodState(tx, r.departmentId, r.performanceMonth);
    if (s.working) throw conflict("REPORT_EXISTS", "Đã có bản hiệu chỉnh đang xử lý.", [{ id: s.working.id }]);
    const [dept] = await tx.select().from(departments).where(eq(departments.id, r.departmentId));
    const v = r.reportVersion + 1;
    const [n] = await tx
      .insert(monthlyReports)
      .values({ reportCode: reportCode(dept!.code, r.performanceMonth, v), departmentId: r.departmentId, performanceMonth: r.performanceMonth, reportVersion: v, replacesReportId: id, revisionReason: reason, managerNote: r.managerNote, employeeNotes: r.employeeNotes, createdBy: ctx.user.id })
      .returning();
    await audit(tx, ctx, { entity: "monthly_report", entityId: n!.id, departmentId: r.departmentId, action: "OPEN_REVISION", old: { reportCode: r.reportCode }, new: { reportCode: n!.reportCode }, reason });
    await notifyManagers(tx, r.departmentId, { type: "REPORT_REVISION", title: `Mở bản hiệu chỉnh KPI tháng ${fmtMonth(r.performanceMonth)}`, body: reason, url: "/monthly/department" });
    return { id: n!.id, reportCode: n!.reportCode, status: n!.status };
  });
}

/** Đọc bản khóa từ snapshot và kiểm tra mã băm; không bao giờ tính lại. */
export async function loadLocked(conn: Conn, id: string) {
  const [r] = await conn.select().from(monthlyReports).where(eq(monthlyReports.id, id));
  if (!r) throw notFound("Bảng KPI tháng");
  if (r.status !== "LOCKED" && r.status !== "SUPERSEDED") throw conflict("REPORT_NOT_LOCKED", "Chỉ xuất báo cáo chính thức sau khi lãnh đạo phê duyệt và khóa kỳ.");
  const payload = r.reportPayload as ReportPayload;
  if (sha256(canonicalJson(payload)) !== r.reportSha256) throw conflict("INTEGRITY_ERROR", "Mã băm báo cáo không khớp. Liên hệ quản trị hệ thống.");
  return { report: r, payload, sha256: r.reportSha256! };
}

export async function getReport(ctx: Ctx, id: string) {
  const db = getDb();
  const meta = await reportMeta(db, id);
  if (!meta || !canReadDept(ctx.user, meta.departmentId)) throw notFound("Bảng KPI tháng");
  const locked = meta.status === "LOCKED" || meta.status === "SUPERSEDED";
  const sheet = locked ? (await loadLocked(db, id)).payload.sheet : await computeMonth(db, meta.departmentId, meta.performanceMonth);
  const [versions, exports] = await Promise.all([
    db
      .select({ id: monthlyReports.id, reportCode: monthlyReports.reportCode, status: monthlyReports.status, lockedAt: monthlyReports.lockedAt })
      .from(monthlyReports)
      .where(and(eq(monthlyReports.departmentId, meta.departmentId), eq(monthlyReports.performanceMonth, meta.performanceMonth)))
      .orderBy(desc(monthlyReports.reportVersion)),
    db.select({ format: reportExports.exportFormat, sha256: reportExports.sha256, at: reportExports.exportedAt, by: users.displayName }).from(reportExports).innerJoin(users, eq(users.id, reportExports.exportedBy)).where(eq(reportExports.reportVersionId, id)).orderBy(desc(reportExports.exportedAt)).limit(20),
  ]);
  return { ...meta, isOfficial: locked, sheet, hash: sheetHash(sheet), versions, exports };
}

export const zReportList = z.object({ month: zMonth.optional(), departmentId: z.guid().optional() });

/** Tổng hợp các nhóm cho màn hình phê duyệt và dashboard. */
export async function monthOverview(ctx: Ctx, month: string) {
  const db = getDb();
  const scope = readableDeptIds(ctx.user);
  const ds = (await db.select().from(departments).where(eq(departments.isActive, true)).orderBy(departments.sortOrder)).filter((d) => scope === null || scope.includes(d.id));
  return Promise.all(
    ds.map(async (d) => {
      const state = await periodState(db, d.id, month);
      // Kỳ đã khóa và không hiệu chỉnh: lấy đúng snapshot
      const sheet = state.isLocked ? (await loadLocked(db, state.lockedReport!.id)).payload.sheet : await computeMonth(db, d.id, month);
      const id = state.working?.id ?? state.lockedReport?.id;
      return { departmentId: d.id, departmentCode: d.code, departmentName: d.name, period: state, report: id ? await reportMeta(db, id) : null, totals: sheet.totals, blockers: state.isLocked ? [] : sheet.blockers, hash: sheetHash(sheet), isOfficial: state.isLocked, sheet };
    }),
  );
}

export async function listReports(ctx: Ctx, q: z.output<typeof zReportList>) {
  const scope = readableDeptIds(ctx.user);
  if (q.departmentId) assertReadDept(ctx.user, q.departmentId);
  if (scope && !scope.length) return { items: [], total: 0 };
  const rows = await getDb()
    .select({ id: monthlyReports.id })
    .from(monthlyReports)
    .where(and(scope ? inArray(monthlyReports.departmentId, scope) : undefined, q.departmentId ? eq(monthlyReports.departmentId, q.departmentId) : undefined, q.month ? eq(monthlyReports.performanceMonth, q.month) : undefined))
    .orderBy(desc(monthlyReports.performanceMonth), monthlyReports.departmentId, desc(monthlyReports.reportVersion))
    .limit(200);
  const items = await Promise.all(rows.map((r) => reportMeta(getDb(), r.id)));
  return { items, total: items.length };
}

/** KPI của chính nhân viên: bản khóa lấy từ snapshot, chưa khóa thì ghi rõ là tạm tính. */
export async function myKpi(ctx: Ctx, month: string) {
  const me = ctx.user.employeeId;
  if (!me) throw invalid("NO_EMPLOYEE_PROFILE", "Tài khoản chưa gắn hồ sơ nhân sự nên không có KPI cá nhân.");
  const db = getDb();
  const history = await db
    .select({ scoreId: monthlyEmployeeScores.id, month: monthlyReports.performanceMonth, reportId: monthlyReports.id, reportCode: monthlyReports.reportCode, departmentId: monthlyReports.departmentId, kpi: monthlyEmployeeScores.finalKpi, grade: monthlyEmployeeScores.grade, lockedAt: monthlyReports.lockedAt })
    .from(monthlyEmployeeScores)
    .innerJoin(monthlyReports, eq(monthlyReports.id, monthlyEmployeeScores.reportVersionId))
    .where(and(eq(monthlyEmployeeScores.employeeId, me), eq(monthlyReports.status, "LOCKED")))
    .orderBy(desc(monthlyReports.performanceMonth));
  const official = history.find((h) => h.month === month);
  const sheet = official ? (await loadLocked(db, official.reportId)).payload.sheet : await computeMonth(db, (await departmentsOfMonth(db, [me], month)).get(me) ?? ctx.user.employeeDepartmentId!, month);
  const row = sheet.rows.find((r) => r.employeeId === me) ?? null;
  return {
    month,
    isOfficial: !!official,
    reportCode: official?.reportCode ?? null,
    scoreId: official?.scoreId ?? null,
    policy: sheet.policy,
    row,
    forecast: official ? null : (forecast(sheet).find((x) => x.employeeId === me) ?? null),
    // Chỉ trả lý do của chính mình và lý do chung, không lộ người khác
    blockers: official ? [] : sheet.blockers.filter((b) => !b.employeeId || b.employeeId === me).map(({ code, message }) => ({ code, message })),
    history: history.map(({ departmentId: _, reportId: __, ...h }) => h),
  };
}

export const zRevision = z.object({ reason: zText(10, 2000) });
