/**
 * Việc lặp lại theo lịch và giao việc cả tuần.
 * Trưởng phòng cấu hình một lần cho từng người; hệ thống tạo việc NHÁP mỗi tuần, Trưởng phòng bấm một nút để giao cho mọi nhóm.
 * Việc nháp chưa giao thì nhân viên chưa thấy và chưa có điểm.
 */
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, employeeMonthTargets, employees, jobs, workPackages, workPlans, workTemplates } from "@/db/schema";
import { allocatePoints, Decimal, equalShares, KpiRuleError, sumDec } from "@/domain/kpi";
import { addDays, fromVn, isoWeekday, isoWeekLabel, vnDate, vnMonth, weekStartOf } from "@/domain/time";
import { AppError, conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { zDate, zDecimal, zOptText, zText } from "../api";
import { audit, notifyManagers } from "../audit";
import { canReadDept, managesDept, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { effectiveVersion } from "./catalog";
import { assertPeriodsWritable } from "./period";
import { policyForDisplay } from "./policy";
import { composeTask, draftPlan, insertPackage, publishPlan, type TaskInput, tryEach } from "./tasks";

type Template = typeof workTemplates.$inferSelect;
type Recurrence = Template["recurrence"];
const zWeek = zDate.refine((d) => isoWeekday(d) === 1, "Tuần phải bắt đầu từ thứ Hai");

/** Việc có lặp lại ở tuần bắt đầu weekStart không */
export function occursInWeek(t: { recurrence: Recurrence; anchorWeek: string | null }, weekStart: string) {
  if (t.recurrence === "WEEKLY") return true;
  if (t.recurrence === "MONTHLY") return Number(weekStart.slice(8)) <= 7; // tuần có thứ Hai đầu tiên của tháng
  const weeks = Math.round((Date.parse(weekStart) - Date.parse(t.anchorWeek!)) / (7 * 86_400_000));
  return weeks >= 0 && weeks % 2 === 0;
}
/** Các tuần (thứ Hai) thuộc một tháng */
const mondaysOf = (month: string) => {
  const out: string[] = [];
  for (let d = weekStartOf(`${month}-01`) < `${month}-01` ? addDays(weekStartOf(`${month}-01`), 7) : `${month}-01`; d.startsWith(month); d = addDays(d, 7)) out.push(d);
  return out;
};

/** Ngày hạn không được trước ngày bắt đầu; tỷ phần phải đủ 100% và đúng người tham gia. */
const zTemplateBase = z.object({
  title: zText(3, 400),
  expectedOutput: zText(3, 4000),
  checklist: z.array(zText(1, 500)).max(30).default([]),
  scaleFactor: zDecimal.default("1"),
  scaleReason: zOptText(1000),
  scopeKey: zOptText(250),
  startWeekday: z.coerce.number().int().min(1).max(7),
  dueWeekday: z.coerce.number().int().min(1).max(7),
  evidenceRequired: z.boolean().default(false),
  assigneeIds: z.array(z.guid()).min(1, "Chọn ít nhất một người").max(50),
  shares: z.record(z.guid(), zDecimal).nullish(),
  recurrence: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]).default("WEEKLY"),
  anchorWeek: zWeek.nullish(),
});
const refine = <T extends z.ZodType<z.output<typeof zTemplateBase>>>(s: T) =>
  s.refine((t) => t.dueWeekday >= t.startWeekday, { path: ["dueWeekday"], message: "Ngày hạn phải từ ngày bắt đầu trở đi" }).refine((t) => t.recurrence !== "BIWEEKLY" || !!t.anchorWeek, { path: ["anchorWeek"], message: "Chọn tuần bắt đầu của chu kỳ 2 tuần" });
export const zTemplate = refine(zTemplateBase.extend({ departmentId: z.guid(), jobCode: z.string().min(1) }));
export const zTemplatePatch = refine(zTemplateBase);
export const zGenerate = z.object({ departmentId: z.guid(), weekStart: zWeek, templateIds: z.array(z.guid()).optional() });
export const zWeekAction = z.object({ weekStart: zWeek });
export const zCopy = z.object({ fromEmployeeId: z.guid(), toEmployeeId: z.guid() });

function assertPlanner(ctx: Ctx, departmentId: string) {
  if (managesDept(ctx.user, departmentId)) return;
  throw canReadDept(ctx.user, departmentId) ? forbidden("Chỉ Trưởng phòng Hành chính hoặc phụ trách nhóm được cấu hình việc lặp lại.") : notFound("Việc lặp lại");
}

/** Tỷ phần theo thứ tự người tham gia; NULL = chia đều. */
const sharesOf = (t: { assigneeIds: string[]; shares: Record<string, string> | null }) => {
  const eq = equalShares(t.assigneeIds.length);
  return t.assigneeIds.map((id, i) => t.shares?.[id] ?? eq[i]!);
};
function checkShares(input: { assigneeIds: string[]; shares?: Record<string, string> | null }) {
  if (new Set(input.assigneeIds).size !== input.assigneeIds.length) throw invalid("INVALID_ALLOCATION", "Một người không thể xuất hiện hai lần trong cùng việc.");
  if (!input.shares) return null;
  const keys = Object.keys(input.shares);
  if (keys.length !== input.assigneeIds.length || keys.some((k) => !input.assigneeIds.includes(k))) throw invalid("INVALID_ALLOCATION", "Cần nhập tỷ phần cho đúng những người tham gia.");
  allocatePoints("1", input.assigneeIds.map((id) => input.shares![id]!));
  return input.shares;
}

/** Dữ liệu giao việc của một tuần từ mẫu */
function inputFor(t: Template, deptCode: string, jobCode: string, weekStart: string): TaskInput {
  const shares = sharesOf(t);
  return {
    departmentCode: deptCode,
    workWeekStart: weekStart,
    jobCode,
    title: t.title,
    expectedOutput: t.expectedOutput,
    checklist: t.checklist,
    managerNotes: null,
    startAt: fromVn(addDays(weekStart, t.startWeekday - 1), "08:00").toISOString(),
    dueAt: fromVn(addDays(weekStart, t.dueWeekday - 1), "17:00").toISOString(),
    unitQuantity: t.unitQuantity,
    scaleFactor: t.scaleFactor,
    scaleReason: t.scaleReason,
    scopeKey: t.scopeKey,
    priority: "NORMAL",
    evidenceRequired: t.evidenceRequired,
    assignees: t.assigneeIds.map((employeeId, i) => ({ employeeId, allocationShare: t.assigneeIds.length > 1 ? shares[i] : undefined })),
    adHocReason: null,
    duplicateReason: null,
    backfillReason: null,
  };
}

/** Thử ghép việc cho tuần tới gần nhất có lặp lại: báo trước lỗi (mã chưa duyệt, hệ số chưa có ngưỡng…) thay vì đợi tới thứ Bảy. */
async function previewProblems(conn: Conn, ctx: Ctx, t: Template, deptCode: string, jobCode: string) {
  let week = addDays(weekStartOf(vnDate()), 7);
  for (let i = 0; i < 9 && !occursInWeek(t, week); i++) week = addDays(week, 7);
  try {
    await composeTask(conn, ctx, inputFor(t, deptCode, jobCode, week), { preview: true });
    return [];
  } catch (e) {
    if (e instanceof AppError || e instanceof KpiRuleError) return [e.message];
    throw e;
  }
}

async function staffCheck(conn: Conn, departmentId: string, ids: string[]) {
  const rows = await conn.select().from(employees).where(inArray(employees.id, ids));
  if (rows.length !== new Set(ids).size || rows.some((e) => e.departmentId !== departmentId)) throw invalid("EMPLOYEE_GROUP_MISMATCH", "Người được chọn phải thuộc nhóm của việc.");
}

export async function createTemplate(ctx: Ctx, input: z.output<typeof zTemplate>) {
  assertPlanner(ctx, input.departmentId);
  return getDb().transaction(async (tx) => {
    const { jobCode, ...rest } = input;
    const [job] = await tx.select().from(jobs).where(and(eq(jobs.code, jobCode), eq(jobs.departmentId, input.departmentId)));
    if (!job) throw invalid("JOB_DEPARTMENT_MISMATCH", "Mã công việc không thuộc nhóm.");
    await staffCheck(tx, input.departmentId, input.assigneeIds);
    const shares = checkShares(input);
    const [d] = await tx.select().from(departments).where(eq(departments.id, input.departmentId));
    const [t] = await tx
      .insert(workTemplates)
      .values({ ...rest, shares, anchorWeek: input.recurrence === "BIWEEKLY" ? input.anchorWeek : null, unitQuantity: "1", jobId: job.id, createdBy: ctx.user.id })
      .returning();
    await audit(tx, ctx, { entity: "work_template", entityId: t!.id, departmentId: input.departmentId, action: "CREATE", new: { jobCode, title: input.title, recurrence: input.recurrence, assignees: input.assigneeIds.length } });
    return { ...t!, problems: await previewProblems(tx, ctx, t!, d!.code, jobCode) };
  });
}

export async function updateTemplate(ctx: Ctx, id: string, input: z.output<typeof zTemplatePatch>) {
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select({ t: workTemplates, jobCode: jobs.code, deptCode: departments.code }).from(workTemplates).innerJoin(jobs, eq(jobs.id, workTemplates.jobId)).innerJoin(departments, eq(departments.id, workTemplates.departmentId)).where(eq(workTemplates.id, id)).for("update", { of: workTemplates });
    if (!old) throw notFound("Việc lặp lại");
    assertPlanner(ctx, old.t.departmentId);
    if (!old.t.isActive) throw conflict("TEMPLATE_STOPPED", "Việc lặp lại đã ngừng.");
    await staffCheck(tx, old.t.departmentId, input.assigneeIds);
    const shares = checkShares(input);
    // Việc đã tạo cho các tuần trước giữ nguyên; thay đổi chỉ áp dụng cho lần tạo tiếp theo
    const [t] = await tx
      .update(workTemplates)
      .set({ ...input, shares, anchorWeek: input.recurrence === "BIWEEKLY" ? input.anchorWeek : null, updatedAt: new Date() })
      .where(eq(workTemplates.id, id))
      .returning();
    const keys = Object.keys(input) as (keyof typeof input)[];
    await audit(tx, ctx, { entity: "work_template", entityId: id, departmentId: old.t.departmentId, action: "UPDATE", old: Object.fromEntries(keys.map((k) => [k, old.t[k as keyof Template]])), new: input });
    return { ...t!, problems: await previewProblems(tx, ctx, t!, old.deptCode, old.jobCode) };
  });
}

export async function disableTemplate(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const [t] = await tx.select().from(workTemplates).where(eq(workTemplates.id, id));
    if (!t) throw notFound("Việc lặp lại");
    assertPlanner(ctx, t.departmentId);
    await tx.update(workTemplates).set({ isActive: false, updatedAt: new Date() }).where(eq(workTemplates.id, id));
    await audit(tx, ctx, { entity: "work_template", entityId: id, departmentId: t.departmentId, action: "DISABLE", old: { title: t.title } });
  });
}

/** Sao chép các việc riêng (một người làm) của một người sang người khác cùng nhóm. Việc chung không sao chép để không trùng đầu ra. */
export async function copyTemplates(ctx: Ctx, input: z.output<typeof zCopy>) {
  if (input.fromEmployeeId === input.toEmployeeId) throw invalid("SAME_PERSON", "Chọn người nhận khác người nguồn.");
  return getDb().transaction(async (tx) => {
    const ps = await tx.select().from(employees).where(inArray(employees.id, [input.fromEmployeeId, input.toEmployeeId]));
    const [from, to] = [ps.find((e) => e.id === input.fromEmployeeId), ps.find((e) => e.id === input.toEmployeeId)];
    if (!from || !to || from.departmentId !== to.departmentId) throw invalid("EMPLOYEE_GROUP_MISMATCH", "Hai người phải cùng nhóm.");
    assertPlanner(ctx, from.departmentId);
    if (to.employmentStatus !== "ACTIVE") throw invalid("EMPLOYEE_NOT_ACTIVE", `${to.fullName} đang nghỉ hoặc đã ngừng làm việc.`);
    const list = (await tx.select().from(workTemplates).where(and(eq(workTemplates.departmentId, from.departmentId), eq(workTemplates.isActive, true)))).filter((t) => t.assigneeIds.length === 1 && t.assigneeIds[0] === from.id);
    for (const t of list) {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = t; // eslint-disable-line @typescript-eslint/no-unused-vars
      await tx.insert(workTemplates).values({ ...rest, assigneeIds: [to.id], shares: null, createdBy: ctx.user.id });
    }
    await audit(tx, ctx, { entity: "work_template", departmentId: from.departmentId, action: "COPY", new: { from: from.employeeCode, to: to.employeeCode, count: list.length } });
    return { copied: list.length };
  });
}

/** Lịch việc lặp lại theo từng người, kèm điểm dự kiến mỗi tuần và cả tháng so với điểm tối thiểu */
export async function recurringBoard(ctx: Ctx, departmentId?: string, month = vnMonth()) {
  const scope = departmentId ? [departmentId] : readableDeptIds(ctx.user);
  if (departmentId && !canReadDept(ctx.user, departmentId)) throw notFound("Nhóm");
  if (scope && !scope.length) throw forbidden();
  const db = getDb();
  const [ds, staff, rows, targets, policy] = await Promise.all([
    db.select().from(departments).where(and(eq(departments.isActive, true), scope ? inArray(departments.id, scope) : undefined)).orderBy(departments.sortOrder),
    db.select().from(employees).where(and(eq(employees.employmentStatus, "ACTIVE"), scope ? inArray(employees.departmentId, scope) : undefined)).orderBy(employees.employeeCode),
    db.select({ t: workTemplates, jobCode: jobs.code, jobId: jobs.id }).from(workTemplates).innerJoin(jobs, eq(jobs.id, workTemplates.jobId)).where(and(eq(workTemplates.isActive, true), scope ? inArray(workTemplates.departmentId, scope) : undefined)).orderBy(workTemplates.createdAt),
    db.select().from(employeeMonthTargets).where(and(eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "APPROVED"))),
    policyForDisplay(db, month),
  ]);
  const versions = new Map<string, Awaited<ReturnType<typeof effectiveVersion>>>();
  for (const id of new Set(rows.map((r) => r.jobId))) versions.set(id, await effectiveVersion(db, id, month, policy.calcMode));
  const weeks = mondaysOf(month);
  const items = rows.map(({ t, jobCode, jobId }) => {
    const v = versions.get(jobId);
    const shares = sharesOf(t);
    const pool = v ? new Decimal(v.complexity).mul(policy.pointFactor).mul(t.unitQuantity).mul(t.scaleFactor) : null;
    return {
      ...t,
      jobCode,
      jobName: v?.name ?? null,
      /** null = mã chưa được duyệt cho kỳ này, việc sẽ không tạo được */
      points: pool?.toFixed(6) ?? null,
      shareOf: Object.fromEntries(t.assigneeIds.map((id, i) => [id, shares[i]!])),
      timesInMonth: weeks.filter((w) => occursInWeek(t, w)).length,
    };
  });
  const personal = (id: string) => items.filter((x) => x.assigneeIds.includes(id));
  return {
    month,
    canPlan: ds.some((d) => managesDept(ctx.user, d.id)),
    departments: ds.map((d) => ({ id: d.id, code: d.code, name: d.name, canPlan: managesDept(ctx.user, d.id) })),
    people: staff.map((e) => {
      const mine = personal(e.id);
      const per = (x: (typeof mine)[number]) => (x.points ? new Decimal(x.points).mul(x.shareOf[e.id]!) : new Decimal(0));
      return {
        id: e.id,
        employeeCode: e.employeeCode,
        fullName: e.fullName,
        jobTitle: e.jobTitle,
        departmentId: e.departmentId,
        target: targets.find((t) => t.employeeId === e.id)?.monthlyPoints ?? null,
        weeklyPoints: sumDec(mine.filter((x) => x.recurrence === "WEEKLY").map(per)).toFixed(6),
        monthPoints: sumDec(mine.map((x) => per(x).mul(x.timesInMonth))).toFixed(6),
        templates: mine,
      };
    }),
  };
}

/** Tạo việc nháp của một nhóm cho một tuần từ các việc lặp lại. Chạy lại không tạo trùng. */
export async function generateFromTemplates(ctx: Ctx, input: z.output<typeof zGenerate>) {
  assertPlanner(ctx, input.departmentId);
  return getDb().transaction(async (tx) => {
    const [dept] = await tx.select().from(departments).where(eq(departments.id, input.departmentId));
    if (!dept) throw notFound("Nhóm");
    const plan = await draftPlan(tx, ctx, dept.id, input.weekStart);
    const done = (await tx.select({ t: workPackages.templateId }).from(workPackages).where(and(eq(workPackages.departmentId, dept.id), eq(workPackages.workWeekStart, input.weekStart), ne(workPackages.status, "DA_HUY")))).map((x) => x.t);
    const list = (
      await tx
        .select({ t: workTemplates, jobCode: jobs.code })
        .from(workTemplates)
        .innerJoin(jobs, eq(jobs.id, workTemplates.jobId))
        .where(and(eq(workTemplates.departmentId, dept.id), eq(workTemplates.isActive, true), input.templateIds?.length ? inArray(workTemplates.id, input.templateIds) : undefined))
        .orderBy(workTemplates.createdAt)
    ).filter((x) => occursInWeek(x.t, input.weekStart));
    const todo = list.filter((x) => !done.includes(x.t.id));
    const result = await tryEach(
      todo.map((x) => ({ ...x, title: x.t.title })),
      async ({ t, jobCode }) => {
        const c = await composeTask(tx, ctx, inputFor(t, dept.code, jobCode, input.weekStart));
        await assertPeriodsWritable(tx, dept.id, c.parts.map((x) => x.employeeId), c.month);
        await insertPackage(tx, ctx, c, { workPlanId: plan.id, templateId: t.id });
      },
    );
    await audit(tx, ctx, { entity: "work_plan", entityId: plan.id, departmentId: dept.id, action: "GENERATE", new: { weekStart: input.weekStart, created: result.created } });
    return { id: plan.id, ...result, alreadyExists: list.length - todo.length };
  });
}

/** Tạo việc nháp cho mọi nhóm đang phụ trách. Lỗi của một nhóm không chặn các nhóm khác. */
export async function generateWeek(ctx: Ctx, weekStart: string) {
  const db = getDb();
  const ds = (await db.selectDistinct({ id: departments.id, name: departments.name, o: departments.sortOrder }).from(departments).innerJoin(workTemplates, and(eq(workTemplates.departmentId, departments.id), eq(workTemplates.isActive, true))).where(eq(departments.isActive, true)).orderBy(departments.sortOrder)).filter((d) => managesDept(ctx.user, d.id));
  if (!ds.length) throw conflict("NO_TEMPLATES", "Chưa có việc lặp lại nào trong các nhóm anh/chị phụ trách.");
  const out: { departmentId: string; department: string; planId: string | null; created: number; alreadyExists: number; skipped: { title: string; reason: string }[]; error: string | null }[] = [];
  for (const d of ds) {
    try {
      const g = await generateFromTemplates(ctx, { departmentId: d.id, weekStart });
      out.push({ departmentId: d.id, department: d.name, planId: g.id, created: g.created, alreadyExists: g.alreadyExists, skipped: g.skipped, error: null });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      out.push({ departmentId: d.id, department: d.name, planId: null, created: 0, alreadyExists: 0, skipped: [], error: e.message });
    }
  }
  return { weekStart, weekLabel: isoWeekLabel(weekStart), results: out };
}

/** Tình trạng kế hoạch của một tuần ở mọi nhóm đang phụ trách */
export async function weekPlans(ctx: Ctx, weekStart: string) {
  const scope = readableDeptIds(ctx.user);
  if (scope && !scope.length) throw forbidden();
  const db = getDb();
  const ds = await db.select().from(departments).where(and(eq(departments.isActive, true), scope ? inArray(departments.id, scope) : undefined)).orderBy(departments.sortOrder);
  const plans = await db
    .select({
      id: workPlans.id,
      departmentId: workPlans.departmentId,
      status: workPlans.status,
      drafts: sql<number>`count(${workPackages.id}) FILTER (WHERE ${workPackages.publishState} = 'DRAFT')::int`,
      published: sql<number>`count(${workPackages.id}) FILTER (WHERE ${workPackages.publishState} = 'PUBLISHED' AND ${workPackages.status} <> 'DA_HUY')::int`,
    })
    .from(workPlans)
    .leftJoin(workPackages, eq(workPackages.workPlanId, workPlans.id))
    .where(eq(workPlans.weekStart, weekStart))
    .groupBy(workPlans.id);
  return {
    weekStart,
    weekLabel: isoWeekLabel(weekStart),
    groups: ds.map((d) => {
      const p = plans.find((x) => x.departmentId === d.id);
      return { departmentId: d.id, department: d.name, canPlan: managesDept(ctx.user, d.id), planId: p?.id ?? null, status: p?.status ?? null, drafts: p?.drafts ?? 0, published: p?.published ?? 0 };
    }),
  };
}

/** Giao việc cả tuần: công bố kế hoạch nháp của mọi nhóm đang phụ trách. */
export async function publishWeek(ctx: Ctx, weekStart: string) {
  const w = await weekPlans(ctx, weekStart);
  const todo = w.groups.filter((g) => g.canPlan && g.planId && g.status === "DRAFT" && g.drafts > 0);
  if (!todo.length) throw conflict("NOTHING_TO_PUBLISH", "Không có kế hoạch nháp nào của tuần này để giao.");
  const out: { department: string; published: number; error: string | null }[] = [];
  for (const g of todo) {
    try {
      out.push({ department: g.department, published: (await publishPlan(ctx, g.planId!)).published, error: null });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      out.push({ department: g.department, published: 0, error: e.message });
    }
  }
  const sent = out.reduce((n, x) => n + x.published, 0);
  if (sent) await notifyManagersOnce(ctx, todo.map((g) => g.departmentId), weekStart, sent);
  return { weekStart, results: out };
}

async function notifyManagersOnce(ctx: Ctx, deptIds: string[], weekStart: string, sent: number) {
  const db = getDb();
  await audit(db, ctx, { entity: "work_plan", action: "PUBLISH_WEEK", new: { weekStart, groups: deptIds.length, tasks: sent } });
  for (const d of deptIds) await notifyManagers(db, d, { type: "WEEK_PUBLISHED", title: `Đã giao việc ${isoWeekLabel(weekStart)}`, url: "/week", dedupeKey: `week-published:${d}:${weekStart}` });
}

/** Danh sách mẫu (giữ cho các màn hình cũ) */
export async function listTemplates(ctx: Ctx, departmentId?: string) {
  const b = await recurringBoard(ctx, departmentId);
  const seen = new Map<string, (typeof b.people)[number]["templates"][number]>();
  for (const p of b.people) for (const t of p.templates) seen.set(t.id, t);
  return [...seen.values()];
}
