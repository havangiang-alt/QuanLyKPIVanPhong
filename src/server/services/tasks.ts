/** Kế hoạch tuần, giao việc, mẫu việc định kỳ. Điểm luôn được tính và snapshot tại máy chủ. */
import { and, asc, desc, eq, gte, ilike, inArray, lt, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  departments,
  employeeMonthTargets,
  employees,
  jobs,
  jobVersions,
  taskAssignments,
  taskReviews,
  workPackages,
  workPlans,
  workTemplates,
} from "@/db/schema";
import { PRIORITIES, TASK_STATUSES } from "@/domain/constants";
import { fmtMonth } from "@/lib/labels";
import { allocatePoints, assertScaleApproved, assertSingleUnit, basePoints, Decimal, equalShares, KpiRuleError, packagePoints } from "@/domain/kpi";
import { addDays, fromVn, isoWeekday, isoWeekLabel, performanceMonthOf, vnDate, weekStartOf } from "@/domain/time";
import { conflict, invalid, notFound, scopeDenied } from "@/lib/errors";
import { zDate, zDateTime, zDecimal, zMonth, zOptText, zPage, zText } from "../api";
import { audit, notifyEmployees } from "../audit";
import { assertManageDept, assertReadDept, canReadDept, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { effectiveVersion } from "./catalog";
import { assertPeriodsWritable, getSettings } from "./period";
import { policyForDisplay, policyParams } from "./policy";

const zWeek = zDate.refine((d) => isoWeekday(d) === 1, "Tuần phải bắt đầu từ thứ Hai");

export const zTask = z.object({
  departmentCode: z.string().min(1),
  workWeekStart: zWeek,
  jobCode: z.string().min(1),
  title: zText(3, 400),
  expectedOutput: zText(3, 4000),
  checklist: z.array(zText(1, 500)).max(30).default([]),
  managerNotes: zOptText(2000),
  startAt: zDateTime,
  dueAt: zDateTime,
  unitQuantity: zDecimal.default("1"),
  scaleFactor: zDecimal.default("1"),
  scaleReason: zOptText(1000),
  scopeKey: zOptText(250),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  evidenceRequired: z.boolean().default(false),
  assignees: z
    .array(z.object({ employeeId: z.guid(), allocationShare: zDecimal.optional(), isLead: z.boolean().optional() }))
    .min(1, "Chọn ít nhất một người thực hiện")
    .max(50),
  /** Việc đột xuất: giao ngay, không chờ công bố kế hoạch tuần */
  adHocReason: zOptText(1000),
  duplicateReason: zOptText(1000),
  performanceMonth: zMonth.optional(),
});
export type TaskInput = z.output<typeof zTask>;

const samePosition = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function findDuplicates(conn: Conn, i: { jobId: string; week: string; scopeKey: string | null; employeeIds: string[]; selfId?: string }) {
  const rows = await conn
    .select({ id: workPackages.id, title: workPackages.title, scopeKey: workPackages.scopeKey, employeeId: taskAssignments.employeeId, name: employees.fullName })
    .from(workPackages)
    .innerJoin(taskAssignments, eq(taskAssignments.workPackageId, workPackages.id))
    .innerJoin(employees, eq(employees.id, taskAssignments.employeeId))
    .where(
      and(
        eq(workPackages.jobId, i.jobId),
        eq(workPackages.workWeekStart, i.week),
        ne(workPackages.status, "DA_HUY"),
        i.selfId ? ne(workPackages.id, i.selfId) : undefined,
        sql`lower(trim(coalesce(${workPackages.scopeKey}, ''))) = ${(i.scopeKey ?? "").trim().toLowerCase()}`,
      ),
    );
  return {
    samePerson: rows.filter((r) => i.employeeIds.includes(r.employeeId)),
    sameScope: i.scopeKey ? rows.filter((r) => !i.employeeIds.includes(r.employeeId)) : [],
  };
}

/** Kiểm tra toàn bộ điều kiện giao việc và tính điểm. Dùng chung cho xem trước, lưu nháp, công bố. */
async function composeTask(conn: Conn, ctx: Ctx, input: TaskInput, opt: { selfId?: string; preview?: boolean } = {}) {
  const [dept] = await conn.select().from(departments).where(eq(departments.code, input.departmentCode));
  if (!dept) throw notFound("Bộ phận");
  assertManageDept(ctx.user, dept.id);

  const startAt = new Date(input.startAt);
  const dueAt = new Date(input.dueAt);
  if (dueAt < startAt) throw invalid("INVALID_DATES", "Thời hạn phải sau thời điểm bắt đầu.");
  if (weekStartOf(vnDate(startAt)) !== input.workWeekStart) throw invalid("INVALID_DATES", "Ngày bắt đầu phải nằm trong tuần đã chọn.");

  const settings = await getSettings(conn);
  const month = performanceMonthOf(startAt, dueAt, settings.monthRule);
  if (input.performanceMonth && input.performanceMonth !== month)
    throw invalid("PERFORMANCE_MONTH_MISMATCH", `Theo nguyên tắc ghi kỳ hiện hành, việc này thuộc tháng ${fmtMonth(month)}.`);

  const [job] = await conn.select().from(jobs).where(eq(jobs.code, input.jobCode));
  if (!job) throw notFound("Mã công việc");
  if (job.departmentId !== dept.id) throw invalid("JOB_DEPARTMENT_MISMATCH", `Mã ${job.code} không thuộc bộ phận ${dept.name}.`);
  const policy = await policyForDisplay(conn, month);
  const kpi7 = policy.calcMode === "KPI7";
  const version = job.isArchived ? null : await effectiveVersion(conn, job.id, month, policy.calcMode);
  if (!version)
    throw conflict("UNAPPROVED_JOB", `Mã ${job.code} chưa có phiên bản được phê duyệt có hiệu lực trong tháng ${fmtMonth(month)}; chưa thể giao để tính KPI.`);

  const params = policyParams(policy);
  if (kpi7) {
    assertSingleUnit(input.unitQuantity);
    assertScaleApproved(input.scaleFactor, version.scaleRules);
  }
  const total = packagePoints({ complexity: version.complexity, units: input.unitQuantity, scale: input.scaleFactor }, params);
  if (!new Decimal(input.scaleFactor).eq(1) && (input.scaleReason?.length ?? 0) < 5 && !opt.preview)
    throw invalid("SCALE_REASON_REQUIRED", "Hệ số quy mô khác 1 phải ghi lý do.");

  const ids = input.assignees.map((a) => a.employeeId);
  if (new Set(ids).size !== ids.length) throw invalid("INVALID_ALLOCATION", "Một người không thể xuất hiện hai lần trong cùng gói việc.");
  const staff = await conn.select().from(employees).where(inArray(employees.id, ids));
  // Việc liên nhóm: người giao phải quản lý cả nhóm của người tham gia
  if (staff.length !== ids.length || staff.some((e) => e.departmentId !== dept.id && !(kpi7 && canReadDept(ctx.user, e.departmentId)))) throw scopeDenied();
  const away = staff.filter((e) => e.employmentStatus !== "ACTIVE");
  if (away.length) throw invalid("EMPLOYEE_NOT_ACTIVE", `Không thể giao việc cho: ${away.map((e) => e.fullName).join(", ")} (đang nghỉ/ngừng làm việc).`);

  const warnings: { code: string; message: string }[] = [];
  // Chỉ chặn khi danh mục ghi đúng một chức danh của bộ phận (ví dụ BEP.09 – Bếp chính); mô tả khác chỉ nhắc.
  const limit = version.eligiblePositions;
  if (limit) {
    const wrong = staff.filter((e) => !samePosition(e.jobTitle, limit));
    const [known] = await conn.execute(sql`SELECT 1 FROM positions WHERE department_id = ${dept.id} AND lower(name) = lower(trim(${limit}))`).then((r) => r.rows);
    if (known && wrong.length)
      throw invalid("POSITION_NOT_ELIGIBLE", `Mã ${job.code} chỉ áp dụng cho chức danh ${limit}: ${wrong.map((e) => e.fullName).join(", ")} không phù hợp.`);
    if (!known && wrong.length && limit !== "Theo phân công") warnings.push({ code: "POSITION_NOTE", message: `Đối tượng theo danh mục: ${limit}.` });
  }

  const given = input.assignees.map((a) => a.allocationShare);
  if (given.some(Boolean) && !given.every(Boolean)) throw invalid("INVALID_ALLOCATION", "Cần nhập tỷ phần cho tất cả người tham gia.");
  const equal = equalShares(ids.length);
  let shares = equal;
  if (given.every(Boolean)) {
    allocatePoints(total, given as string[]);
    const isEqual = given.every((s) => new Decimal(s!).minus(new Decimal(1).div(ids.length)).abs().lt("0.00001"));
    if (!isEqual) {
      if (!kpi7 && !settings.customShareEnabled)
        throw invalid("CUSTOM_SHARE_DISABLED", "Chưa được phê duyệt chia tỷ phần khác chia đều (BLOCK-08). Việc nhóm hiện chia đều.");
      shares = given as string[];
    }
  }
  const alloc = allocatePoints(total, shares);

  const dup = await findDuplicates(conn, { jobId: job.id, week: input.workWeekStart, scopeKey: input.scopeKey, employeeIds: ids, selfId: opt.selfId });
  if (dup.samePerson.length)
    throw conflict(
      "DUPLICATE_SHIFT_ASSIGNMENT",
      `${dup.samePerson.map((d) => d.name).join(", ")} đã có việc mã ${job.code} cùng ca/khu vực trong tuần này. Nếu là đầu ra khác, ghi rõ ca/khu vực/yêu cầu để phân biệt.`,
      dup.samePerson.map((d) => ({ taskId: d.id, title: d.title })),
    );
  if (dup.sameScope.length) {
    const message = `Ca/khu vực "${input.scopeKey}" của mã ${job.code} đã giao cho ${dup.sameScope.map((d) => d.name).join(", ")}. Tránh hai người cùng nhận đủ điểm cho một đầu ra.`;
    if (!opt.preview && (input.duplicateReason?.length ?? 0) < 5) throw conflict("DUPLICATE_SCOPE", `${message} Ghi lý do nếu là hai đầu ra độc lập.`);
    warnings.push({ code: "DUPLICATE_SCOPE", message });
  }

  const targets = await conn
    .select({ id: employeeMonthTargets.employeeId })
    .from(employeeMonthTargets)
    .where(and(inArray(employeeMonthTargets.employeeId, ids), eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "APPROVED")));
  const missing = staff.filter((e) => !targets.some((t) => t.id === e.id));
  if (missing.length) warnings.push({ code: "TARGET_MISSING", message: `Chưa có điểm KPI tối thiểu tháng ${fmtMonth(month)} được duyệt: ${missing.map((e) => e.fullName).join(", ")}.` });
  if (!policy.approved) warnings.push({ code: "UNAPPROVED_POLICY", message: "Chính sách KPI chưa được phê duyệt: chỉ lưu nháp được, chưa thể công bố." });
  if (vnDate(startAt).slice(0, 7) !== vnDate(dueAt).slice(0, 7))
    warnings.push({ code: "CROSS_MONTH", message: `Việc giao nhau qua hai tháng, điểm ghi một lần vào tháng ${fmtMonth(month)}${settings.monthRuleConfirmed ? "" : " (nguyên tắc đang chờ phê duyệt)"}.` });
  if (!input.scopeKey && /\bca\b|khu vực/i.test(version.unit)) warnings.push({ code: "SCOPE_HINT", message: "Nên ghi ca/khu vực để kiểm soát trùng đầu ra." });

  return {
    dept,
    job,
    version,
    policy,
    month,
    warnings,
    staff,
    parts: ids.map((employeeId, i) => ({
      employeeId,
      allocationShare: shares[i]!,
      assignedPointsSnapshot: alloc.parts[i]!,
      isLead: employeeId === (input.assignees.find((a) => a.isLead)?.employeeId ?? ids[0]),
    })),
    values: {
      departmentId: dept.id,
      jobId: job.id,
      jobVersionId: version.id,
      policyId: policy.approved ? policy.id : null,
      title: input.title,
      expectedOutput: input.expectedOutput,
      acceptanceChecklist: input.checklist,
      managerNotes: input.managerNotes,
      workWeekStart: input.workWeekStart,
      startAt,
      dueAt,
      performanceMonth: month,
      unitQuantity: input.unitQuantity,
      scaleFactor: input.scaleFactor,
      scaleReason: input.scaleReason,
      complexitySnapshot: version.complexity,
      pointFactorSnapshot: policy.pointFactor,
      basePointsSnapshot: basePoints(version.complexity, policy.pointFactor).toString(),
      totalPointsSnapshot: alloc.total,
      unitSnapshot: version.unit,
      calcMode: policy.calcMode,
      criteriaSnapshot: kpi7 ? version.criteria : [],
      autoAcceptSnapshot: kpi7 && version.autoAccept,
      scopeKey: input.scopeKey,
      duplicateReason: input.duplicateReason,
      priority: input.priority,
      evidenceRequired: input.evidenceRequired,
    },
  };
}

export async function previewTask(ctx: Ctx, input: TaskInput, selfId?: string) {
  const c = await composeTask(getDb(), ctx, input, { preview: true, selfId });
  return {
    performanceMonth: c.month,
    calcMode: c.policy.calcMode,
    scaleUnit: c.version.scaleUnit,
    scaleRules: c.version.scaleRules,
    criteria: c.version.criteria,
    jobSnapshot: { code: c.job.code, name: c.version.name, versionNo: c.version.versionNo, complexity: c.version.complexity, unit: c.version.unit, basePoints: c.values.basePointsSnapshot },
    totalAssignedPoints: c.values.totalPointsSnapshot,
    assignments: c.parts.map((p) => ({ employeeId: p.employeeId, fullName: c.staff.find((e) => e.id === p.employeeId)!.fullName, allocationShare: p.allocationShare, assignedPoints: p.assignedPointsSnapshot })),
    warnings: c.warnings,
  };
}

const weekLock = (tx: Conn, departmentId: string, week: string) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`week:${departmentId}:${week}`}, 0))`);

async function insertPackage(tx: Conn, ctx: Ctx, c: Awaited<ReturnType<typeof composeTask>>, extra: Partial<typeof workPackages.$inferInsert>) {
  const [p] = await tx.insert(workPackages).values({ ...c.values, ...extra, createdBy: ctx.user.id }).returning();
  await tx.insert(taskAssignments).values(c.parts.map((x) => ({ ...x, workPackageId: p!.id })));
  return p!;
}

async function notifyAssigned(tx: Conn, p: { id: string; title: string; dueAt: Date; priority: string }, employeeIds: string[]) {
  const urgent = p.priority === "URGENT";
  await notifyEmployees(tx, employeeIds, { type: "TASK_ASSIGNED", priority: urgent ? "URGENT" : "NORMAL", requiresConfirm: urgent, title: `${urgent ? "Việc khẩn" : "Việc mới"}: ${p.title}`, body: `Hạn ${vnDate(p.dueAt).split("-").reverse().join("/")}`, url: `/my/tasks/${p.id}`, dedupeKey: `assigned:${p.id}` });
}

export const createTask = (ctx: Ctx, input: TaskInput) => getDb().transaction((tx) => createTaskTx(tx, ctx, input));

export async function createTaskTx(tx: Conn, ctx: Ctx, input: TaskInput) {
  const [dept] = await tx.select().from(departments).where(eq(departments.code, input.departmentCode));
  if (!dept) throw notFound("Bộ phận");
  assertManageDept(ctx.user, dept.id);
  await weekLock(tx, dept.id, input.workWeekStart);
  const c = await composeTask(tx, ctx, input);
  await assertPeriodsWritable(tx, dept.id, c.parts.map((x) => x.employeeId), c.month);
  const [plan] = await tx.select().from(workPlans).where(and(eq(workPlans.departmentId, dept.id), eq(workPlans.weekStart, input.workWeekStart)));
  if (input.adHocReason) {
    if (input.adHocReason.length < 5) throw invalid("REASON_REQUIRED", "Ghi rõ lý do giao việc đột xuất.");
    if (!c.policy.approved) throw conflict("UNAPPROVED_POLICY", `Chưa có chính sách KPI được phê duyệt cho tháng ${fmtMonth(c.month)}.`);
    const p = await insertPackage(tx, ctx, c, { adHocReason: input.adHocReason, workPlanId: plan?.status === "PUBLISHED" ? plan.id : null, publishState: "PUBLISHED", publishedAt: new Date() });
    await notifyAssigned(tx, p, c.parts.map((x) => x.employeeId));
    await audit(tx, ctx, { entity: "task", entityId: p.id, departmentId: dept.id, action: "ASSIGN_AD_HOC", new: { jobCode: c.job.code, title: p.title, points: p.totalPointsSnapshot, month: c.month }, reason: input.adHocReason });
    return { id: p.id, publishState: p.publishState, warnings: c.warnings };
  }
  if (plan?.status === "PUBLISHED") throw conflict("PLAN_PUBLISHED", "Kế hoạch tuần đã công bố. Việc bổ sung phải ghi lý do phát sinh.");
  const planId = plan?.id ?? (await tx.insert(workPlans).values({ departmentId: dept.id, weekStart: input.workWeekStart, createdBy: ctx.user.id }).returning())[0]!.id;
  const p = await insertPackage(tx, ctx, c, { workPlanId: planId });
  await audit(tx, ctx, { entity: "task", entityId: p.id, departmentId: dept.id, action: "CREATE_DRAFT", new: { jobCode: c.job.code, title: p.title, points: p.totalPointsSnapshot, month: c.month } });
  return { id: p.id, publishState: p.publishState, workPlanId: planId, warnings: c.warnings };
}

/** Dựng lại dữ liệu nhập từ một gói đã lưu (dùng khi sửa nháp, công bố, sao chép tuần). */
async function toInput(conn: Conn, id: string): Promise<{ pkg: typeof workPackages.$inferSelect; input: TaskInput }> {
  const [r] = await conn
    .select({ p: workPackages, dept: departments.code, job: jobs.code })
    .from(workPackages)
    .innerJoin(departments, eq(departments.id, workPackages.departmentId))
    .innerJoin(jobs, eq(jobs.id, workPackages.jobId))
    .where(eq(workPackages.id, id));
  if (!r) throw notFound("Công việc");
  const as = await conn.select().from(taskAssignments).where(eq(taskAssignments.workPackageId, id)).orderBy(desc(taskAssignments.allocationShare), taskAssignments.id);
  const p = r.p;
  return {
    pkg: p,
    input: {
      departmentCode: r.dept,
      workWeekStart: p.workWeekStart,
      jobCode: r.job,
      title: p.title,
      expectedOutput: p.expectedOutput,
      checklist: p.acceptanceChecklist,
      managerNotes: p.managerNotes,
      startAt: p.startAt.toISOString(),
      dueAt: p.dueAt.toISOString(),
      unitQuantity: p.unitQuantity,
      scaleFactor: p.scaleFactor,
      scaleReason: p.scaleReason,
      scopeKey: p.scopeKey,
      priority: p.priority,
      evidenceRequired: p.evidenceRequired,
      assignees: as.map((a) => ({ employeeId: a.employeeId, allocationShare: a.allocationShare, isLead: a.isLead })),
      adHocReason: null,
      duplicateReason: p.duplicateReason,
    },
  };
}

async function draftForUpdate(tx: Conn, ctx: Ctx, id: string) {
  const [p] = await tx.select().from(workPackages).where(eq(workPackages.id, id)).for("update");
  if (!p || !canReadDept(ctx.user, p.departmentId)) throw notFound("Công việc");
  if (p.publishState !== "DRAFT") throw conflict("ALREADY_PUBLISHED", "Việc đã giao: chỉ được đổi hạn, hủy hoặc mở lại theo quy trình.");
  return p;
}

export async function updateDraft(ctx: Ctx, id: string, input: TaskInput) {
  return getDb().transaction(async (tx) => {
    const p = await draftForUpdate(tx, ctx, id);
    const c = await composeTask(tx, ctx, input, { selfId: id });
    if (c.dept.id !== p.departmentId || input.workWeekStart !== p.workWeekStart) throw invalid("PLAN_MISMATCH", "Không đổi bộ phận/tuần của việc nháp; hãy tạo việc mới.");
    await assertPeriodsWritable(tx, p.departmentId, c.parts.map((x) => x.employeeId), c.month);
    await tx.update(workPackages).set({ ...c.values, rowVersion: p.rowVersion + 1, updatedAt: new Date() }).where(eq(workPackages.id, id));
    await tx.delete(taskAssignments).where(eq(taskAssignments.workPackageId, id));
    await tx.insert(taskAssignments).values(c.parts.map((x) => ({ ...x, workPackageId: id })));
    await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "UPDATE_DRAFT", old: { title: p.title, points: p.totalPointsSnapshot }, new: { title: input.title, points: c.values.totalPointsSnapshot } });
    return { id, warnings: c.warnings };
  });
}

export const zAssignees = z.object({ assignees: zTask.shape.assignees });
export async function setAssignees(ctx: Ctx, id: string, assignees: TaskInput["assignees"]) {
  const { pkg, input } = await toInput(getDb(), id);
  assertManageDept(ctx.user, pkg.departmentId);
  return updateDraft(ctx, id, { ...input, assignees });
}

export async function deleteDraft(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const p = await draftForUpdate(tx, ctx, id);
    await tx.delete(taskAssignments).where(eq(taskAssignments.workPackageId, id));
    await tx.delete(workPackages).where(eq(workPackages.id, id));
    await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "DELETE_DRAFT", old: { title: p.title } });
  });
}

/* ---------- Kế hoạch tuần ---------- */
export const zPlanCreate = z.object({ departmentId: z.guid(), weekStart: zWeek, note: zOptText(1000) });
export const zPlanQuery = z.object({ departmentId: z.guid().optional(), month: zMonth.optional() });
export const zClone = z.object({ weekStart: zWeek });

export async function createPlan(ctx: Ctx, input: z.output<typeof zPlanCreate>) {
  assertManageDept(ctx.user, input.departmentId);
  return getDb().transaction(async (tx) => {
    const [dup] = await tx.select().from(workPlans).where(and(eq(workPlans.departmentId, input.departmentId), eq(workPlans.weekStart, input.weekStart)));
    if (dup) throw conflict("PLAN_EXISTS", "Bộ phận đã có kế hoạch cho tuần này.", [{ id: dup.id }]);
    const [p] = await tx.insert(workPlans).values({ ...input, createdBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "work_plan", entityId: p!.id, departmentId: input.departmentId, action: "CREATE", new: { weekStart: input.weekStart } });
    return p;
  });
}

export async function updatePlanNote(ctx: Ctx, id: string, note: string | null) {
  return getDb().transaction(async (tx) => {
    const p = await planForRead(tx, ctx, id);
    if (p.status !== "DRAFT") throw conflict("PLAN_PUBLISHED", "Kế hoạch đã công bố, không sửa ghi chú.");
    await tx.update(workPlans).set({ note, updatedAt: new Date() }).where(eq(workPlans.id, id));
    await audit(tx, ctx, { entity: "work_plan", entityId: id, departmentId: p.departmentId, action: "UPDATE", old: { note: p.note }, new: { note } });
  });
}

export async function listPlans(ctx: Ctx, q: z.output<typeof zPlanQuery>) {
  if (q.departmentId) assertReadDept(ctx.user, q.departmentId);
  const scope = q.departmentId ? [q.departmentId] : readableDeptIds(ctx.user);
  if (scope && !scope.length) throw scopeDenied();
  const rows = await getDb()
    .select({
      id: workPlans.id,
      departmentId: workPlans.departmentId,
      departmentName: departments.name,
      weekStart: workPlans.weekStart,
      status: workPlans.status,
      note: workPlans.note,
      publishedAt: workPlans.publishedAt,
      taskCount: sql<number>`count(${workPackages.id}) FILTER (WHERE ${workPackages.status} <> 'DA_HUY')::int`,
      acceptedCount: sql<number>`count(${workPackages.id}) FILTER (WHERE ${workPackages.status} = 'DA_NGHIEM_THU')::int`,
      totalPoints: sql<string>`coalesce(sum(${workPackages.totalPointsSnapshot}) FILTER (WHERE ${workPackages.status} <> 'DA_HUY'), 0)::text`,
    })
    .from(workPlans)
    .innerJoin(departments, eq(departments.id, workPlans.departmentId))
    .leftJoin(workPackages, eq(workPackages.workPlanId, workPlans.id))
    .where(
      and(
        scope ? inArray(workPlans.departmentId, scope) : undefined,
        q.month ? gte(workPlans.weekStart, addDays(`${q.month}-01`, -6)) : undefined,
        q.month ? lt(workPlans.weekStart, sql`(${`${q.month}-01`}::date + interval '1 month')`) : undefined,
      ),
    )
    .groupBy(workPlans.id, departments.id)
    .orderBy(desc(workPlans.weekStart), departments.sortOrder);
  return { items: rows.map((r) => ({ ...r, weekLabel: isoWeekLabel(r.weekStart), weekEnd: addDays(r.weekStart, 6) })), total: rows.length };
}

async function planForRead(conn: Conn, ctx: Ctx, id: string) {
  const [p] = await conn.select({ p: workPlans, departmentName: departments.name, departmentCode: departments.code }).from(workPlans).innerJoin(departments, eq(departments.id, workPlans.departmentId)).where(eq(workPlans.id, id));
  if (!p || !canReadDept(ctx.user, p.p.departmentId)) throw notFound("Kế hoạch tuần");
  return { ...p.p, departmentName: p.departmentName, departmentCode: p.departmentCode };
}

export async function getPlan(ctx: Ctx, id: string) {
  const db = getDb();
  const plan = await planForRead(db, ctx, id);
  const [tasks, staff] = await Promise.all([
    taskRows(db, [eq(workPackages.workPlanId, id)]),
    db.select({ id: employees.id, employeeCode: employees.employeeCode, fullName: employees.fullName, jobTitle: employees.jobTitle }).from(employees).where(and(eq(employees.departmentId, plan.departmentId), eq(employees.employmentStatus, "ACTIVE"))).orderBy(employees.employeeCode),
  ]);
  const months = [...new Set([plan.weekStart.slice(0, 7), addDays(plan.weekStart, 6).slice(0, 7)])];
  const targets = await db
    .select({ employeeId: employeeMonthTargets.employeeId, month: employeeMonthTargets.performanceMonth, monthlyPoints: employeeMonthTargets.monthlyPoints })
    .from(employeeMonthTargets)
    .where(and(inArray(employeeMonthTargets.performanceMonth, months), eq(employeeMonthTargets.approvalState, "APPROVED")));
  return {
    ...plan,
    weekLabel: isoWeekLabel(plan.weekStart),
    weekEnd: addDays(plan.weekStart, 6),
    months,
    tasks,
    staff: staff.map((e) => ({ ...e, targets: targets.filter((t) => t.employeeId === e.id).map(({ month, monthlyPoints }) => ({ month, monthlyPoints })) })),
  };
}

export async function publishPlan(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const plan = await planForRead(tx, ctx, id);
    assertManageDept(ctx.user, plan.departmentId);
    await weekLock(tx, plan.departmentId, plan.weekStart);
    const [fresh] = await tx.select().from(workPlans).where(eq(workPlans.id, id)).for("update");
    if (fresh!.status === "PUBLISHED") throw conflict("PLAN_PUBLISHED", "Kế hoạch tuần đã được công bố.");
    const drafts = await tx.select({ id: workPackages.id }).from(workPackages).where(and(eq(workPackages.workPlanId, id), eq(workPackages.publishState, "DRAFT"))).orderBy(workPackages.createdAt);
    if (!drafts.length) throw conflict("PLAN_EMPTY", "Kế hoạch chưa có việc nào để công bố.");
    for (const d of drafts) {
      // Tính lại theo danh mục và chính sách hiệu lực tại thời điểm công bố
      const { input } = await toInput(tx, d.id);
      const c = await composeTask(tx, ctx, input, { selfId: d.id });
      if (!c.policy.approved) throw conflict("UNAPPROVED_POLICY", `Chưa có chính sách KPI được phê duyệt cho tháng ${fmtMonth(c.month)}.`);
      await assertPeriodsWritable(tx, plan.departmentId, c.parts.map((x) => x.employeeId), c.month);
      await tx.delete(taskAssignments).where(eq(taskAssignments.workPackageId, d.id));
      await tx.insert(taskAssignments).values(c.parts.map((x) => ({ ...x, workPackageId: d.id })));
      const [p] = await tx.update(workPackages).set({ ...c.values, publishState: "PUBLISHED", publishedAt: new Date(), updatedAt: new Date() }).where(eq(workPackages.id, d.id)).returning();
      await notifyAssigned(tx, p!, c.parts.map((x) => x.employeeId));
    }
    await tx.update(workPlans).set({ status: "PUBLISHED", publishedAt: new Date(), updatedAt: new Date() }).where(eq(workPlans.id, id));
    await audit(tx, ctx, { entity: "work_plan", entityId: id, departmentId: plan.departmentId, action: "PUBLISH", new: { weekStart: plan.weekStart, taskCount: drafts.length } });
    return { published: drafts.length };
  });
}

/** Gom các lỗi nghiệp vụ theo từng việc để báo lại thay vì dừng cả lô. */
async function tryEach<T extends { title: string }>(list: T[], run: (x: T) => Promise<void>) {
  const skipped: { title: string; reason: string }[] = [];
  let created = 0;
  for (const x of list) {
    try {
      await run(x);
      created++;
    } catch (e) {
      const err = e as { code?: string; message: string; status?: number };
      if (!(e instanceof KpiRuleError) && !err.status) throw e;
      skipped.push({ title: x.title, reason: err.message });
    }
  }
  return { created, skipped };
}

async function draftPlan(tx: Conn, ctx: Ctx, departmentId: string, weekStart: string) {
  await weekLock(tx, departmentId, weekStart);
  const [plan] = await tx.select().from(workPlans).where(and(eq(workPlans.departmentId, departmentId), eq(workPlans.weekStart, weekStart)));
  if (plan?.status === "PUBLISHED") throw conflict("PLAN_PUBLISHED", "Tuần đích đã công bố kế hoạch.");
  return plan ?? (await tx.insert(workPlans).values({ departmentId, weekStart, createdBy: ctx.user.id }).returning())[0]!;
}

/** Chỉ sao chép phần giao việc; không sao chép kết quả, minh chứng hay điểm nghiệm thu. */
export async function clonePlan(ctx: Ctx, id: string, weekStart: string) {
  return getDb().transaction(async (tx) => {
    const src = await planForRead(tx, ctx, id);
    assertManageDept(ctx.user, src.departmentId);
    if (weekStart === src.weekStart) throw invalid("SAME_WEEK", "Chọn tuần khác tuần nguồn.");
    const plan = await draftPlan(tx, ctx, src.departmentId, weekStart);
    const shift = Date.parse(weekStart) - Date.parse(src.weekStart);
    const list = await tx.select({ id: workPackages.id, title: workPackages.title, templateId: workPackages.templateId }).from(workPackages).where(and(eq(workPackages.workPlanId, id), ne(workPackages.status, "DA_HUY"))).orderBy(workPackages.createdAt);
    const result = await tryEach(list, async (s) => {
      const { input } = await toInput(tx, s.id);
      const move = (iso: string) => new Date(Date.parse(iso) + shift).toISOString();
      const c = await composeTask(tx, ctx, { ...input, workWeekStart: weekStart, startAt: move(input.startAt), dueAt: move(input.dueAt) });
      await assertPeriodsWritable(tx, src.departmentId, c.parts.map((x) => x.employeeId), c.month);
      await insertPackage(tx, ctx, c, { workPlanId: plan.id });
    });
    await audit(tx, ctx, { entity: "work_plan", entityId: plan.id, departmentId: src.departmentId, action: "CLONE", new: { from: src.weekStart, to: weekStart, created: result.created } });
    return { id: plan.id, ...result };
  });
}

/* ---------- Mẫu việc định kỳ ---------- */
export const zTemplate = z
  .object({
    departmentId: z.guid(),
    jobCode: z.string().min(1),
    title: zText(3, 400),
    expectedOutput: zText(3, 4000),
    checklist: z.array(zText(1, 500)).max(30).default([]),
    unitQuantity: zDecimal.default("1"),
    scaleFactor: zDecimal.default("1"),
    scaleReason: zOptText(1000),
    scopeKey: zOptText(250),
    startWeekday: z.coerce.number().int().min(1).max(7),
    dueWeekday: z.coerce.number().int().min(1).max(7),
    evidenceRequired: z.boolean().default(false),
    assigneeIds: z.array(z.guid()).min(1).max(50),
  })
  .refine((t) => t.dueWeekday >= t.startWeekday, "Ngày hạn phải từ ngày bắt đầu trở đi");
export const zGenerate = z.object({ departmentId: z.guid(), weekStart: zWeek, templateIds: z.array(z.guid()).optional() });

export async function listTemplates(ctx: Ctx, departmentId?: string) {
  if (departmentId) assertReadDept(ctx.user, departmentId);
  const scope = departmentId ? [departmentId] : readableDeptIds(ctx.user);
  if (scope && !scope.length) throw scopeDenied();
  const db = getDb();
  const rows = await db
    .select({ t: workTemplates, jobCode: jobs.code, departmentName: departments.name, departmentCode: departments.code })
    .from(workTemplates)
    .innerJoin(jobs, eq(jobs.id, workTemplates.jobId))
    .innerJoin(departments, eq(departments.id, workTemplates.departmentId))
    .where(and(eq(workTemplates.isActive, true), scope ? inArray(workTemplates.departmentId, scope) : undefined))
    .orderBy(departments.sortOrder, workTemplates.createdAt);
  const ids = [...new Set(rows.flatMap((r) => r.t.assigneeIds))];
  const names = ids.length ? await db.select({ id: employees.id, name: employees.fullName }).from(employees).where(inArray(employees.id, ids)) : [];
  return rows.map((r) => ({ ...r.t, jobCode: r.jobCode, departmentName: r.departmentName, departmentCode: r.departmentCode, assignees: r.t.assigneeIds.map((i) => names.find((n) => n.id === i)?.name ?? "?") }));
}

export async function createTemplate(ctx: Ctx, input: z.output<typeof zTemplate>) {
  assertManageDept(ctx.user, input.departmentId);
  return getDb().transaction(async (tx) => {
    const { jobCode, ...rest } = input;
    const [job] = await tx.select().from(jobs).where(and(eq(jobs.code, jobCode), eq(jobs.departmentId, input.departmentId)));
    if (!job) throw invalid("JOB_DEPARTMENT_MISMATCH", "Mã công việc không thuộc bộ phận.");
    const n = await tx.$count(employees, and(inArray(employees.id, input.assigneeIds), eq(employees.departmentId, input.departmentId)));
    if (n !== new Set(input.assigneeIds).size) throw scopeDenied();
    const [t] = await tx.insert(workTemplates).values({ ...rest, jobId: job.id, createdBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "work_template", entityId: t!.id, departmentId: input.departmentId, action: "CREATE", new: { jobCode, title: input.title } });
    return t;
  });
}

export async function disableTemplate(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const [t] = await tx.select().from(workTemplates).where(eq(workTemplates.id, id));
    if (!t || !canReadDept(ctx.user, t.departmentId)) throw notFound("Mẫu việc");
    await tx.update(workTemplates).set({ isActive: false }).where(eq(workTemplates.id, id));
    await audit(tx, ctx, { entity: "work_template", entityId: id, departmentId: t.departmentId, action: "DISABLE", old: { title: t.title } });
  });
}

/** Sinh việc nháp từ mẫu cho một tuần. Chạy lại không sinh trùng. */
export async function generateFromTemplates(ctx: Ctx, input: z.output<typeof zGenerate>) {
  assertManageDept(ctx.user, input.departmentId);
  return getDb().transaction(async (tx) => {
    const [dept] = await tx.select().from(departments).where(eq(departments.id, input.departmentId));
    if (!dept) throw notFound("Bộ phận");
    const plan = await draftPlan(tx, ctx, dept.id, input.weekStart);
    const done = (await tx.select({ t: workPackages.templateId }).from(workPackages).where(and(eq(workPackages.departmentId, dept.id), eq(workPackages.workWeekStart, input.weekStart), ne(workPackages.status, "DA_HUY")))).map((x) => x.t);
    const list = await tx
      .select({ t: workTemplates, jobCode: jobs.code })
      .from(workTemplates)
      .innerJoin(jobs, eq(jobs.id, workTemplates.jobId))
      .where(and(eq(workTemplates.departmentId, dept.id), eq(workTemplates.isActive, true), input.templateIds?.length ? inArray(workTemplates.id, input.templateIds) : undefined))
      .orderBy(workTemplates.createdAt);
    const todo = list.filter((x) => !done.includes(x.t.id));
    const result = await tryEach(
      todo.map((x) => ({ ...x, title: x.t.title })),
      async ({ t, jobCode }) => {
        const c = await composeTask(tx, ctx, {
          departmentCode: dept.code,
          workWeekStart: input.weekStart,
          jobCode,
          title: t.title,
          expectedOutput: t.expectedOutput,
          checklist: t.checklist,
          managerNotes: null,
          startAt: fromVn(addDays(input.weekStart, t.startWeekday - 1), "08:00").toISOString(),
          dueAt: fromVn(addDays(input.weekStart, t.dueWeekday - 1), "17:00").toISOString(),
          unitQuantity: t.unitQuantity,
          scaleFactor: t.scaleFactor,
          scaleReason: t.scaleReason,
          scopeKey: t.scopeKey,
          priority: "NORMAL",
          evidenceRequired: t.evidenceRequired,
          assignees: t.assigneeIds.map((employeeId) => ({ employeeId })),
          adHocReason: null,
          duplicateReason: null,
        });
        await assertPeriodsWritable(tx, dept.id, c.parts.map((x) => x.employeeId), c.month);
        await insertPackage(tx, ctx, c, { workPlanId: plan.id, templateId: t.id });
      },
    );
    await audit(tx, ctx, { entity: "work_plan", entityId: plan.id, departmentId: dept.id, action: "GENERATE", new: { weekStart: input.weekStart, created: result.created } });
    return { id: plan.id, ...result, alreadyExists: list.length - todo.length };
  });
}

/* ---------- Truy vấn ---------- */
export const DONE_FOR_DUE = ["CHO_NGHIEM_THU", "DA_NGHIEM_THU", "DA_HUY"] as const;

/** Gói việc kèm lượt giao. Khi lọc theo nhân viên, chỉ trả về lượt của người đó. */
export async function taskRows(conn: Conn, where: (SQL | undefined)[], opt: { limit?: number; offset?: number; onlyEmployeeId?: string } = {}) {
  const pkgs = await conn
    .select({
      id: workPackages.id,
      workPlanId: workPackages.workPlanId,
      departmentId: workPackages.departmentId,
      departmentName: departments.name,
      departmentCode: departments.code,
      jobCode: jobs.code,
      jobName: jobVersions.name,
      title: workPackages.title,
      scopeKey: workPackages.scopeKey,
      workWeekStart: workPackages.workWeekStart,
      startAt: workPackages.startAt,
      dueAt: workPackages.dueAt,
      performanceMonth: workPackages.performanceMonth,
      unit: workPackages.unitSnapshot,
      unitQuantity: workPackages.unitQuantity,
      scaleFactor: workPackages.scaleFactor,
      complexity: workPackages.complexitySnapshot,
      totalPoints: workPackages.totalPointsSnapshot,
      priority: workPackages.priority,
      calcMode: workPackages.calcMode,
      criteria: workPackages.criteriaSnapshot,
      isRecurring: sql<boolean>`${workPackages.templateId} IS NOT NULL`,
      evidenceRequired: workPackages.evidenceRequired,
      adHocReason: workPackages.adHocReason,
      publishState: workPackages.publishState,
      status: workPackages.status,
      rowVersion: workPackages.rowVersion,
    })
    .from(workPackages)
    .innerJoin(departments, eq(departments.id, workPackages.departmentId))
    .innerJoin(jobs, eq(jobs.id, workPackages.jobId))
    .innerJoin(jobVersions, eq(jobVersions.id, workPackages.jobVersionId))
    .where(and(...where))
    .orderBy(asc(workPackages.dueAt), workPackages.id)
    .limit(opt.limit ?? 500)
    .offset(opt.offset ?? 0);
  if (!pkgs.length) return [];
  const as = await conn
    .select({
      id: taskAssignments.id,
      workPackageId: taskAssignments.workPackageId,
      employeeId: taskAssignments.employeeId,
      employeeCode: employees.employeeCode,
      fullName: employees.fullName,
      allocationShare: taskAssignments.allocationShare,
      isLead: taskAssignments.isLead,
      assignedPoints: taskAssignments.assignedPointsSnapshot,
      status: taskAssignments.progressStatus,
      percent: taskAssignments.progressPercent,
      acknowledgedAt: taskAssignments.acknowledgedAt,
      submittedAt: taskAssignments.submittedAt,
      pauseReviewDate: taskAssignments.pauseReviewDate,
      rate: taskReviews.acceptanceRate,
      acceptanceMode: taskReviews.mode,
      awardedPoints: sql<string | null>`CASE WHEN ${taskAssignments.currentReviewId} IS NULL THEN NULL ELSE ${taskReviews.awardedPointsSnapshot} END`,
    })
    .from(taskAssignments)
    .innerJoin(employees, eq(employees.id, taskAssignments.employeeId))
    .leftJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId))
    .where(and(inArray(taskAssignments.workPackageId, pkgs.map((p) => p.id)), opt.onlyEmployeeId ? eq(taskAssignments.employeeId, opt.onlyEmployeeId) : undefined))
    .orderBy(employees.employeeCode);
  const now = new Date();
  return pkgs.map((p) => {
    const assignments = as.filter((a) => a.workPackageId === p.id).map(({ workPackageId: _, ...a }) => a);
    const open = assignments.some((a) => !(DONE_FOR_DUE as readonly string[]).includes(a.status));
    return { ...p, isOverdue: p.publishState === "PUBLISHED" && p.dueAt < now && open, assignments };
  });
}
export type TaskRow = Awaited<ReturnType<typeof taskRows>>[number];

export const zTaskQuery = z.object({
  departmentId: z.guid().optional(),
  employeeId: z.guid().optional(),
  month: zMonth.optional(),
  weekStart: zWeek.optional(),
  from: zDate.optional(),
  to: zDate.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  overdue: z.enum(["1"]).optional(),
  q: z.string().max(100).optional(),
  ...zPage,
});

export function taskFilters(q: z.output<typeof zTaskQuery>, onlyEmployeeId?: string): (SQL | undefined)[] {
  const emp = onlyEmployeeId ?? q.employeeId;
  const mine = (cond?: SQL) =>
    sql`EXISTS (SELECT 1 FROM task_assignments ta WHERE ta.work_package_id = ${workPackages.id} ${emp ? sql`AND ta.employee_id = ${emp}` : sql``} ${cond ? sql`AND ${cond}` : sql``})`;
  return [
    q.departmentId ? eq(workPackages.departmentId, q.departmentId) : undefined,
    q.month ? eq(workPackages.performanceMonth, q.month) : undefined,
    q.weekStart ? eq(workPackages.workWeekStart, q.weekStart) : undefined,
    q.from ? gte(workPackages.dueAt, fromVn(q.from)) : undefined,
    q.to ? lt(workPackages.dueAt, fromVn(addDays(q.to, 1))) : undefined,
    q.q ? or(ilike(workPackages.title, `%${q.q}%`), ilike(jobs.code, `%${q.q}%`)) : undefined,
    emp ? mine() : undefined,
    q.status ? mine(sql`ta.progress_status = ${q.status}`) : undefined,
    q.overdue ? and(lte(workPackages.dueAt, new Date()), eq(workPackages.publishState, "PUBLISHED"), mine(sql`ta.progress_status NOT IN ('CHO_NGHIEM_THU','DA_NGHIEM_THU','DA_HUY')`)) : undefined,
  ];
}

async function page(where: (SQL | undefined)[], q: { page: number; pageSize: number }, onlyEmployeeId?: string) {
  const db = getDb();
  const [items, [c]] = await Promise.all([
    taskRows(db, where, { limit: q.pageSize, offset: (q.page - 1) * q.pageSize, onlyEmployeeId }),
    db.select({ n: sql<number>`count(*)::int` }).from(workPackages).innerJoin(jobs, eq(jobs.id, workPackages.jobId)).where(and(...where)),
  ]);
  return { items, total: c!.n, page: q.page, pageSize: q.pageSize };
}

export async function listTasks(ctx: Ctx, q: z.output<typeof zTaskQuery>) {
  const u = ctx.user;
  if (q.departmentId) assertReadDept(u, q.departmentId);
  const scope = readableDeptIds(u);
  // Nhân viên gọi /tasks: chỉ nhận dữ liệu của chính mình, kể cả khi sửa employeeId
  if (scope && !scope.length) return listMyTasks(ctx, q);
  return page([scope ? inArray(workPackages.departmentId, scope) : undefined, ...taskFilters(q)], q);
}

export async function listMyTasks(ctx: Ctx, q: z.output<typeof zTaskQuery>) {
  const me = ctx.user.employeeId;
  if (!me) return { items: [], total: 0, page: 1, pageSize: q.pageSize };
  return page([eq(workPackages.publishState, "PUBLISHED"), ...taskFilters({ ...q, employeeId: undefined }, me)], q, me);
}

