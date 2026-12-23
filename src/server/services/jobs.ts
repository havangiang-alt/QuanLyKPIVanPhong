/**
 * Tác vụ định kỳ (npm run jobs). Chạy lại bao nhiêu lần cũng không tạo trùng.
 * Ca, chuyến xe và việc tích checklist không đi qua đây: chúng không bao giờ tự sinh điểm.
 */
import { and, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { type Conn, getDb } from "@/db";
import { departments, employees, jobRuns, taskAssignments, userRoles, users, workPackages, workTemplates } from "@/db/schema";
import { addDays, fromVn, isoWeekday, vnDate, weekStartOf } from "@/domain/time";
import { KpiRuleError } from "@/domain/kpi";
import { AppError } from "@/lib/errors";
import { AUTO_ACCEPT_LABEL, AUTO_DAILY_LABEL } from "@/lib/labels";
import { audit, notifyEmployees, notifyManagers } from "../audit";
import { type Ctx, loadUserById } from "../session";
import { insertReview, log, postLedger, refreshPackage, setAssignment } from "./execution";
import { assertPeriodsWritable, getSettings } from "./period";
import { generateFromTemplates } from "./recurring";
import { vehicleAlerts } from "./vehicles";

/** Việc nháp tự tạo đứng tên Trưởng phòng Hành chính đang hoạt động; nội dung vẫn phải do người này duyệt rồi công bố. */
async function headCtx(conn: Conn): Promise<Ctx | null> {
  const [h] = await conn
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, "OFFICE_HEAD")))
    .where(eq(users.isActive, true))
    .orderBy(users.createdAt)
    .limit(1);
  const user = h ? await loadUserById(h.id) : null;
  return user ? { user, requestId: "job-recurring", ip: null, userAgent: "job" } : null;
}

/** Từ thứ Bảy: tạo nháp tuần sau cho mọi nhóm có mẫu định kỳ. */
export async function recurringDrafts(today = vnDate()) {
  const db = getDb();
  if (!(await getSettings(db)).recurringDraftEnabled) return { skipped: "Chưa bật tự tạo việc nháp (thiết lập OPEN-07)." };
  if (isoWeekday(today) < 6) return { skipped: "Chỉ chạy từ thứ Bảy." };
  const ctx = await headCtx(db);
  if (!ctx) return { skipped: "Chưa có tài khoản Trưởng phòng Hành chính." };
  const weekStart = addDays(weekStartOf(today), 7);
  const ds = await db
    .selectDistinct({ id: departments.id, name: departments.name })
    .from(departments)
    .innerJoin(workTemplates, and(eq(workTemplates.departmentId, departments.id), eq(workTemplates.isActive, true)))
    .where(eq(departments.isActive, true));
  const result: { department: string; created?: number; alreadyExists?: number; skipped?: string }[] = [];
  for (const d of ds) {
    try {
      const g = await generateFromTemplates(ctx, { departmentId: d.id, weekStart });
      result.push({ department: d.name, created: g.created, alreadyExists: g.alreadyExists, skipped: g.skipped.map((s) => `${s.title}: ${s.reason}`).join("; ") || undefined });
      if (g.created) await notifyManagers(db, d.id, { type: "DRAFTS_READY", title: `Có ${g.created} việc nháp tuần sau của nhóm ${d.name} chờ duyệt`, url: `/work-templates?week=${weekStart}`, dedupeKey: `drafts:${d.id}:${weekStart}` });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      result.push({ department: d.name, skipped: e.message });
    }
  }
  return { weekStart, result };
}

/**
 * Tự nghiệm thu 100% việc định kỳ khi có đủ: thời hạn do lãnh đạo duyệt, phiên bản mã cho phép, việc sinh từ mẫu định kỳ,
 * nhân viên đã nộp kết quả, quá hạn báo ngoại lệ, không có lỗi ghi nhận trên việc, chưa từng bị trả lại.
 */
export async function autoAccept(now = new Date()) {
  const db = getDb();
  const { autoAcceptHours } = await getSettings(db);
  if (!autoAcceptHours) return { skipped: "Chưa duyệt thời hạn tự nghiệm thu (thiết lập OPEN-07)." };
  const limit = new Date(now.getTime() - autoAcceptHours * 3_600_000);
  const eligible = and(
    eq(workPackages.calcMode, "KPI7"),
    eq(workPackages.publishState, "PUBLISHED"),
    eq(workPackages.autoAcceptSnapshot, true),
    sql`${workPackages.templateId} IS NOT NULL`,
    lt(workPackages.dueAt, limit),
    eq(taskAssignments.progressStatus, "CHO_NGHIEM_THU"),
    // Nộp muộn là một ngoại lệ: để trưởng phòng xem xét
    lte(taskAssignments.submittedAt, workPackages.dueAt),
    sql`NOT EXISTS (SELECT 1 FROM quality_findings f WHERE f.work_package_id = ${workPackages.id} AND f.status <> 'DISMISSED')`,
    sql`NOT EXISTS (SELECT 1 FROM task_reviews r WHERE r.assignment_id = ${taskAssignments.id})`,
  );
  const join = (conn: Conn) => conn.select({ a: taskAssignments, p: workPackages, e: employees }).from(taskAssignments).innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId)).innerJoin(employees, eq(employees.id, taskAssignments.employeeId));
  const list = await join(db).where(eligible).limit(500);
  let accepted = 0;
  const skipped: string[] = [];
  for (const x of list) {
    try {
      await db.transaction(async (tx) => {
        await assertPeriodsWritable(tx, x.p.departmentId, [x.a.employeeId], x.p.performanceMonth);
        await tx.execute(sql`SELECT id FROM work_packages WHERE id = ${x.p.id} FOR UPDATE`);
        // Đọc lại sau khi khóa: trưởng phòng có thể vừa nghiệm thu hoặc vừa ghi lỗi
        const [r] = await join(tx).where(and(eligible, inArray(taskAssignments.id, [x.a.id])));
        if (!r) return;
        const review = await insertReview(tx, null, r, { outcome: "ACCEPT", rate: "1", comment: AUTO_ACCEPT_LABEL });
        await setAssignment(tx, r.a.id, { progressStatus: "DA_NGHIEM_THU", currentReviewId: review.id });
        await postLedger(tx, r, "ACCEPT", review.id, review.awardedPointsSnapshot);
        await log(tx, null, { packageId: r.p.id, assignmentId: r.a.id, kind: "REVIEW", from: "CHO_NGHIEM_THU", to: "DA_NGHIEM_THU", note: AUTO_ACCEPT_LABEL, meta: { rate: "1", awardedPoints: review.awardedPointsSnapshot, mode: "AUTO_NO_EXCEPTION" } });
        await refreshPackage(tx, r.p.id);
        await audit(tx, null, { entity: "review", entityId: review.id, departmentId: r.p.departmentId, action: "AUTO_ACCEPT", new: { assignmentId: r.a.id, awardedPoints: review.awardedPointsSnapshot } });
        await notifyEmployees(tx, [r.a.employeeId], { type: "REVIEWED", title: `${AUTO_ACCEPT_LABEL}: ${r.p.title}`, url: `/my/tasks/${r.p.id}` });
        accepted++;
      });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      skipped.push(`${x.p.title}: ${e.message}`);
    }
  }
  return { accepted, skipped };
}

/**
 * Nhóm được bật "Tự hoàn thành cuối ngày" (ví dụ tạp vụ): hết ngày hạn mà nhân viên chưa nộp kết quả
 * thì hệ thống tự hoàn thành 100%. Trưởng phòng kiểm tra ngẫu nhiên và hạ mức nếu thực tế không đạt.
 * Không áp dụng: nhóm không bật, việc bắt buộc minh chứng, việc đang chờ xử lý/tạm dừng/đã nộp/đã hủy, việc có lỗi chất lượng chưa xử lý.
 */
export async function autoCompleteDaily(now = new Date()) {
  const db = getDb();
  // Chạy lúc 06:00: mọi việc có hạn trước 00:00 hôm nay (giờ Việt Nam) đã hết ngày
  const cutoff = fromVn(vnDate(now));
  const eligible = and(
    sql`${departments.autoCompleteSince} IS NOT NULL`,
    sql`${workPackages.dueAt} >= ${departments.autoCompleteSince}`,
    eq(workPackages.publishState, "PUBLISHED"),
    eq(workPackages.evidenceRequired, false),
    lt(workPackages.dueAt, cutoff),
    inArray(taskAssignments.progressStatus, ["CHUA_THUC_HIEN", "DANG_THUC_HIEN"]),
    sql`${taskAssignments.submittedAt} IS NULL`,
    sql`NOT EXISTS (SELECT 1 FROM quality_findings f WHERE f.work_package_id = ${workPackages.id} AND f.status <> 'DISMISSED')`,
  );
  const join = (conn: Conn) =>
    conn
      .select({ a: taskAssignments, p: workPackages, e: employees })
      .from(taskAssignments)
      .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
      .innerJoin(departments, eq(departments.id, workPackages.departmentId))
      .innerJoin(employees, eq(employees.id, taskAssignments.employeeId));
  const list = await join(db).where(eligible).limit(1000);
  let completed = 0;
  const skipped: string[] = [];
  for (const x of list) {
    try {
      await db.transaction(async (tx) => {
        await assertPeriodsWritable(tx, x.p.departmentId, [x.a.employeeId], x.p.performanceMonth);
        await tx.execute(sql`SELECT id FROM work_packages WHERE id = ${x.p.id} FOR UPDATE`);
        // Đọc lại sau khi khóa: nhân viên có thể vừa nộp, trưởng phòng có thể vừa hủy hoặc tắt chế độ
        const [r] = await join(tx).where(and(eligible, eq(taskAssignments.id, x.a.id)));
        if (!r) return;
        const review = await insertReview(tx, null, r, { outcome: "ACCEPT", rate: "1", comment: AUTO_DAILY_LABEL, autoMode: "AUTO_DAILY" });
        await setAssignment(tx, r.a.id, { progressStatus: "DA_NGHIEM_THU", progressPercent: 100, currentReviewId: review.id });
        await postLedger(tx, r, "ACCEPT", review.id, review.awardedPointsSnapshot);
        await log(tx, null, { packageId: r.p.id, assignmentId: r.a.id, kind: "REVIEW", from: r.a.progressStatus, to: "DA_NGHIEM_THU", percent: 100, note: AUTO_DAILY_LABEL, meta: { rate: "1", awardedPoints: review.awardedPointsSnapshot, mode: "AUTO_DAILY" } });
        await refreshPackage(tx, r.p.id);
        await audit(tx, null, { entity: "review", entityId: review.id, departmentId: r.p.departmentId, action: "AUTO_COMPLETE", new: { assignmentId: r.a.id, awardedPoints: review.awardedPointsSnapshot } });
        await notifyEmployees(tx, [r.a.employeeId], { type: "REVIEWED", title: `${AUTO_DAILY_LABEL}: ${r.p.title}`, url: `/my/tasks/${r.p.id}` });
        completed++;
      });
    } catch (e) {
      if (!(e instanceof AppError) && !(e instanceof KpiRuleError)) throw e;
      skipped.push(`${x.p.title} – ${x.e.fullName}: ${e.message}`);
    }
  }
  return { completed, skipped };
}

export async function runJobs() {
  const db = getDb();
  const out: Record<string, unknown> = {};
  const jobs: [string, () => Promise<unknown>][] = [
    ["recurringDrafts", () => recurringDrafts()],
    ["autoAccept", () => autoAccept()],
    ["autoCompleteDaily", () => autoCompleteDaily()],
    ["vehicleAlerts", async () => ({ vehicles: await vehicleAlerts(db) })],
  ];
  for (const [name, run] of jobs) {
    // Hai tiến trình chạy cùng lúc: tiến trình sau bỏ qua thay vì làm trùng
    const result = await db.transaction(async (tx) => {
      const [l] = (await tx.execute<{ ok: boolean }>(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`job:${name}`}, 0)) AS ok`)).rows;
      return l!.ok ? run() : { skipped: "Đang chạy ở tiến trình khác." };
    });
    await db.insert(jobRuns).values({ jobName: name, result: result ?? {} });
    out[name] = result;
  }
  return out;
}
