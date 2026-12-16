/** Dashboard, thông báo, lịch sử, nhật ký và checklist trước vận hành. */
import { and, desc, eq, gte, ilike, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  appeals,
  auditEvents,
  departments,
  employeeMonthTargets,
  employees,
  jobs,
  jobVersions,
  kpiExceptions,
  kpiPolicies,
  monthlyEmployeeScores,
  monthlyReports,
  notifications,
  scoreAdjustments,
  taskAssignments,
  taskProgress,
  userDepartmentScopes,
  userRoles,
  users,
  workPackages,
} from "@/db/schema";
import { OPEN_APPEAL_STATUSES } from "@/domain/constants";
import { Decimal, sumDec } from "@/domain/kpi";
import { addDays, addMonths, fromVn, vnDate, vnMonth, weekStartOf } from "@/domain/time";
import { fmtMonth as mm } from "@/lib/labels";
import { notFound } from "@/lib/errors";
import { zDate, zMonth, zPage } from "../api";
import { notifyUsers } from "../audit";
import { hasRole, isAccountant, isAdmin, isApprover, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { monthOverview, myKpi } from "./monthly";
import { getSettings, listSettings } from "./period";
import { effectivePolicy } from "./policy";
import { listMyTasks, zTaskQuery } from "./tasks";

const OPEN_WORK = ["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "CHO_XU_LY", "TAM_DUNG"] as const;

/* ---------- Dashboard ---------- */
export const zSummary = z.object({ month: zMonth.default(() => vnMonth()), departmentId: z.guid().optional() });

export async function dashboard(ctx: Ctx, q: z.output<typeof zSummary>) {
  const scope = readableDeptIds(ctx.user);
  const [personal, management, admin] = await Promise.all([
    ctx.user.employeeId ? personalBoard(ctx, q.month) : null,
    scope === null || scope.length ? managementBoard(ctx, q.month, q.departmentId) : null,
    isAdmin(ctx.user) ? adminBoard() : null,
  ]);
  return { month: q.month, personal, management, admin };
}

async function personalBoard(ctx: Ctx, month: string) {
  const db = getDb();
  const me = ctx.user.employeeId!;
  const week = weekStartOf(vnDate());
  const [kpi, all, [w], [o]] = await Promise.all([
    myKpi(ctx, month),
    listMyTasks(ctx, zTaskQuery.parse({ month, pageSize: 100 })),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(taskAssignments)
      .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
      .where(and(eq(taskAssignments.employeeId, me), eq(workPackages.workWeekStart, week), eq(workPackages.publishState, "PUBLISHED"), sql`${taskAssignments.progressStatus} <> 'DA_HUY'`)),
    db.select({ n: sql<number>`count(*)::int` }).from(appeals).where(and(eq(appeals.employeeId, me), inArray(appeals.status, OPEN_APPEAL_STATUSES))),
  ]);
  const mine = all.items.map((t) => ({ t, a: t.assignments[0]! }));
  const open = mine.filter((x) => (OPEN_WORK as readonly string[]).includes(x.a.status));
  return {
    weekTasks: w!.n,
    pendingReview: mine.filter((x) => x.a.status === "CHO_NGHIEM_THU").length,
    overdue: mine.filter((x) => x.t.isOverdue).length,
    openAppeals: o!.n,
    isOfficial: kpi.isOfficial,
    target: kpi.row?.target ?? null,
    assignedPoints: kpi.row?.assignedPoints ?? "0",
    awardedPoints: kpi.row?.awardedPoints ?? "0",
    kpi: kpi.row?.kpi ?? null,
    grade: kpi.isOfficial ? (kpi.row?.grade ?? null) : null,
    thresholds: { aMin: kpi.policy.aMin, bMin: kpi.policy.bMin },
    statusCounts: countBy(mine.map((x) => x.a.status)),
    upcoming: open.slice(0, 6).map(({ t, a }) => ({ id: t.id, title: t.title, jobCode: t.jobCode, dueAt: t.dueAt, isOverdue: t.isOverdue, status: a.status, points: a.assignedPoints })),
  };
}

const countBy = (xs: string[]) => {
  const r: Record<string, number> = {};
  for (const x of xs) r[x] = (r[x] ?? 0) + 1;
  return r;
};

async function managementBoard(ctx: Ctx, month: string, departmentId?: string) {
  const db = getDb();
  const all = (await monthOverview(ctx, month)).filter((d) => !departmentId || d.departmentId === departmentId);
  const ids = all.map((d) => d.departmentId);
  const none = sql`false`;
  const inDept = ids.length ? inArray(workPackages.departmentId, ids) : none;
  const empDept = ids.length ? inArray(employees.departmentId, ids) : none;
  const [status, late, [tg], [ex], [ad], [ap]] = await Promise.all([
    db
      .select({ departmentId: workPackages.departmentId, status: taskAssignments.progressStatus, n: sql<number>`count(*)::int` })
      .from(taskAssignments)
      .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
      .where(and(inDept, eq(workPackages.performanceMonth, month), eq(workPackages.publishState, "PUBLISHED")))
      .groupBy(workPackages.departmentId, taskAssignments.progressStatus),
    db
      .select({ departmentId: workPackages.departmentId, n: sql<number>`count(*)::int` })
      .from(taskAssignments)
      .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
      .where(and(inDept, eq(workPackages.performanceMonth, month), eq(workPackages.publishState, "PUBLISHED"), isNull(workPackages.backfillReason), lt(workPackages.dueAt, new Date()), inArray(taskAssignments.progressStatus, [...OPEN_WORK])))
      .groupBy(workPackages.departmentId),
    db.select({ n: sql<number>`count(*)::int` }).from(employeeMonthTargets).innerJoin(employees, eq(employees.id, employeeMonthTargets.employeeId)).where(and(empDept, eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "PROPOSED"))),
    db.select({ n: sql<number>`count(*)::int` }).from(kpiExceptions).innerJoin(employees, eq(employees.id, kpiExceptions.employeeId)).where(and(empDept, eq(kpiExceptions.performanceMonth, month), eq(kpiExceptions.status, "OPEN"))),
    db.select({ n: sql<number>`count(*)::int` }).from(scoreAdjustments).innerJoin(employees, eq(employees.id, scoreAdjustments.employeeId)).where(and(empDept, eq(scoreAdjustments.performanceMonth, month), eq(scoreAdjustments.status, "PROPOSED"))),
    db.select({ n: sql<number>`count(*)::int` }).from(appeals).innerJoin(employees, eq(employees.id, appeals.employeeId)).where(and(empDept, eq(appeals.performanceMonth, month), inArray(appeals.status, OPEN_APPEAL_STATUSES))),
  ]);
  return {
    departments: all.map((d) => {
      const counts = Object.fromEntries(status.filter((s) => s.departmentId === d.departmentId).map((s) => [s.status, s.n]));
      const { A, B, C, ...totals } = d.totals;
      return {
        departmentId: d.departmentId,
        departmentCode: d.departmentCode,
        departmentName: d.departmentName,
        reportStatus: d.report?.status ?? "NONE",
        reportId: d.report?.id ?? null,
        isOfficial: d.isOfficial,
        blockers: d.blockers.length,
        ...totals,
        // Số A/B/C chỉ công bố với kỳ đã khóa
        grades: d.isOfficial ? { A, B, C } : null,
        assignedPoints: sumDec(d.sheet.rows.map((r) => r.assignedPoints)).toFixed(),
        awardedPoints: sumDec(d.sheet.rows.map((r) => r.awardedPoints)).toFixed(),
        statusCounts: counts,
        overdue: late.find((l) => l.departmentId === d.departmentId)?.n ?? 0,
      };
    }),
    workload: all.flatMap((d) =>
      d.sheet.rows.map((r) => ({ employeeId: r.employeeId, employeeCode: r.employeeCode, fullName: r.fullName, departmentName: d.departmentName, jobTitle: r.jobTitle, target: r.target, assigned: r.assignedPoints, awarded: r.awardedPoints })),
    ),
    pending: { targets: tg!.n, exceptions: ex!.n, adjustments: ad!.n, appeals: ap!.n, reports: all.filter((d) => d.report?.status === "SUBMITTED").length },
  };
}

async function adminBoard() {
  const db = getDb();
  const [usersActive, notActivated, locked, jobsTotal, jobsPending, [lastImport]] = await Promise.all([
    db.$count(users, eq(users.isActive, true)),
    db.$count(users, and(eq(users.isActive, true), isNull(users.passwordHash))),
    db.$count(users, eq(users.isActive, false)),
    db.$count(jobs),
    db.$count(jobVersions, inArray(jobVersions.approvalState, ["DRAFT", "PROPOSED"])),
    db.select({ at: auditEvents.createdAt, entity: auditEvents.entityType }).from(auditEvents).where(eq(auditEvents.action, "IMPORT")).orderBy(desc(auditEvents.createdAt)).limit(1),
  ]);
  return { usersActive, notActivated, locked, jobsTotal, jobsPending, lastImport: lastImport ?? null };
}

export const zTrend = z.object({ months: z.coerce.number().int().min(2).max(24).default(6), departmentId: z.guid().optional(), scope: z.enum(["mine", "departments"]).default("mine") });

/** Chỉ dùng số liệu các kỳ đã khóa. */
export async function trend(ctx: Ctx, q: z.output<typeof zTrend>) {
  const db = getDb();
  const from = addMonths(vnMonth(), 1 - q.months);
  const base = db
    .select({ month: monthlyReports.performanceMonth, departmentId: monthlyReports.departmentId, departmentName: departments.name, employeeId: monthlyEmployeeScores.employeeId, kpi: monthlyEmployeeScores.finalKpi, grade: monthlyEmployeeScores.grade })
    .from(monthlyEmployeeScores)
    .innerJoin(monthlyReports, eq(monthlyReports.id, monthlyEmployeeScores.reportVersionId))
    .innerJoin(departments, eq(departments.id, monthlyReports.departmentId));
  const locked = and(eq(monthlyReports.status, "LOCKED"), gte(monthlyReports.performanceMonth, from));
  if (q.scope === "mine") {
    const me = ctx.user.employeeId;
    const rows = me ? await base.where(and(locked, eq(monthlyEmployeeScores.employeeId, me))).orderBy(monthlyReports.performanceMonth) : [];
    return { scope: q.scope, points: rows.map((r) => ({ month: r.month, kpi: r.kpi, grade: r.grade })) };
  }
  const scope = readableDeptIds(ctx.user);
  const rows = await base
    .where(and(locked, scope ? (scope.length ? inArray(monthlyReports.departmentId, scope) : sql`false`) : undefined, q.departmentId ? eq(monthlyReports.departmentId, q.departmentId) : undefined))
    .orderBy(monthlyReports.performanceMonth, departments.sortOrder);
  // Người không đánh giá (nghỉ hợp lệ trọn tháng) không tính vào trung bình
  const evaluated = (g: typeof rows) => g.filter((x) => x.kpi !== null);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.month}:${r.departmentId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return {
    scope: q.scope,
    points: [...groups.values()].map((g) => ({
      month: g[0]!.month,
      departmentId: g[0]!.departmentId,
      departmentName: g[0]!.departmentName,
      employees: g.length,
      averageKpi: sumDec(evaluated(g).map((x) => x.kpi!)).div(Math.max(1, evaluated(g).length)).toFixed(4, Decimal.ROUND_DOWN),
      A: g.filter((x) => x.grade === "A").length,
      B: g.filter((x) => x.grade === "B").length,
      C: g.filter((x) => x.grade === "C").length,
    })),
  };
}

/* ---------- Thông báo ---------- */
export async function listNotifications(ctx: Ctx) {
  const db = getDb();
  await remindDue(ctx);
  const [items, unread, toConfirm] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, ctx.user.id)).orderBy(desc(notifications.createdAt)).limit(50),
    db.$count(notifications, and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt))),
    db.$count(notifications, and(eq(notifications.userId, ctx.user.id), eq(notifications.requiresConfirm, true), isNull(notifications.confirmedAt))),
  ]);
  return { toConfirm, items: items.map(({ userId: _, dedupeKey: __, ...n }) => n), unread };
}

/** Nhắc việc gần hạn (24 giờ) và quá hạn; khóa trùng bảo đảm mỗi mốc chỉ nhắc một lần. */
async function remindDue(ctx: Ctx) {
  const me = ctx.user.employeeId;
  if (!me) return;
  const db = getDb();
  const rows = await db
    .select({ id: workPackages.id, title: workPackages.title, dueAt: workPackages.dueAt })
    .from(taskAssignments)
    .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
    .where(and(eq(taskAssignments.employeeId, me), eq(workPackages.publishState, "PUBLISHED"), isNull(workPackages.backfillReason), inArray(taskAssignments.progressStatus, [...OPEN_WORK]), lt(workPackages.dueAt, new Date(Date.now() + 86_400_000))))
    .limit(50);
  for (const r of rows) {
    const late = r.dueAt < new Date();
    await notifyUsers(db, [ctx.user.id], {
      type: late ? "TASK_OVERDUE" : "TASK_DUE_SOON",
      title: `${late ? "Quá hạn" : "Sắp đến hạn"}: ${r.title}`,
      url: `/my/tasks/${r.id}`,
      dedupeKey: `${late ? "late" : "due"}:${r.id}:${r.dueAt.toISOString()}`,
    });
  }
}

export const zConfirm = z.object({ id: z.guid() });
/** Xác nhận đã nắm thông tin (việc khẩn, an toàn). Không thay cho việc xử lý xong. */
export async function confirmNotification(ctx: Ctx, id: string) {
  const now = new Date();
  const [n] = await getDb()
    .update(notifications)
    .set({ confirmedAt: now, readAt: sql`coalesce(${notifications.readAt}, ${now})` })
    .where(and(eq(notifications.id, id), eq(notifications.userId, ctx.user.id), eq(notifications.requiresConfirm, true), isNull(notifications.confirmedAt)))
    .returning();
  if (!n) throw notFound("Thông báo cần xác nhận");
}

export const zRead = z.object({ ids: z.array(z.guid()).max(100).optional() });
export async function readNotifications(ctx: Ctx, ids?: string[]) {
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt), ids ? (ids.length ? inArray(notifications.id, ids) : sql`false`) : undefined));
}

/* ---------- Lịch sử công việc/điểm ---------- */
export const zHistory = z.object({
  month: zMonth.optional(),
  year: z.string().regex(/^\d{4}$/).optional(),
  weekStart: zDate.optional(),
  departmentId: z.guid().optional(),
  employeeId: z.guid().optional(),
  kind: z.enum(["STATUS", "PROGRESS", "COMMENT", "DEADLINE", "SUBMIT", "REVIEW", "REOPEN", "DECISION"]).optional(),
  q: z.string().max(100).optional(),
  ...zPage,
});

export async function history(ctx: Ctx, q: z.output<typeof zHistory>) {
  const db = getDb();
  const scope = readableDeptIds(ctx.user);
  const own = scope !== null && !scope.length;
  const emp = own ? (ctx.user.employeeId ?? "00000000-0000-0000-0000-000000000000") : q.employeeId;
  const where = and(
    eq(workPackages.publishState, "PUBLISHED"),
    scope && !own ? inArray(workPackages.departmentId, scope) : undefined,
    q.departmentId && !own ? eq(workPackages.departmentId, q.departmentId) : undefined,
    // Sự kiện của cả gói (đổi hạn, hủy) hiện cho mọi người tham gia; sự kiện lượt việc chỉ của đúng người
    emp
      ? or(
          eq(taskAssignments.employeeId, emp),
          and(isNull(taskProgress.assignmentId), sql`EXISTS (SELECT 1 FROM task_assignments x WHERE x.work_package_id = ${workPackages.id} AND x.employee_id = ${emp})`),
        )
      : undefined,
    q.month ? eq(workPackages.performanceMonth, q.month) : undefined,
    q.year ? sql`${workPackages.performanceMonth} LIKE ${`${q.year}-%`}` : undefined,
    q.weekStart ? eq(workPackages.workWeekStart, weekStartOf(q.weekStart)) : undefined,
    q.kind ? eq(taskProgress.kind, q.kind) : undefined,
    q.q ? ilike(workPackages.title, `%${q.q}%`) : undefined,
  );
  const items = await db
    .select({
      id: taskProgress.id,
      at: taskProgress.createdAt,
      kind: taskProgress.kind,
      oldStatus: taskProgress.oldStatus,
      newStatus: taskProgress.newStatus,
      percent: taskProgress.percent,
      note: taskProgress.note,
      meta: taskProgress.meta,
      actor: users.displayName,
      taskId: workPackages.id,
      title: workPackages.title,
      jobCode: jobs.code,
      month: workPackages.performanceMonth,
      departmentName: departments.name,
      fullName: employees.fullName,
      total: sql<number>`count(*) OVER ()::int`,
    })
    .from(taskProgress)
    .innerJoin(workPackages, eq(workPackages.id, taskProgress.workPackageId))
    .innerJoin(jobs, eq(jobs.id, workPackages.jobId))
    .innerJoin(departments, eq(departments.id, workPackages.departmentId))
    .leftJoin(users, eq(users.id, taskProgress.actorId))
    .leftJoin(taskAssignments, eq(taskAssignments.id, taskProgress.assignmentId))
    .leftJoin(employees, eq(employees.id, taskAssignments.employeeId))
    .where(where)
    .orderBy(desc(taskProgress.createdAt))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  return { items: items.map(({ total: _, ...x }) => x), total: items[0]?.total ?? 0, page: q.page, pageSize: q.pageSize };
}

/* ---------- Nhật ký thao tác ---------- */
export const zAudit = z.object({
  actor: z.string().max(100).optional(),
  entity: z.string().max(60).optional(),
  entityId: z.guid().optional(),
  action: z.string().max(60).optional(),
  departmentId: z.guid().optional(),
  from: zDate.optional(),
  to: zDate.optional(),
  ...zPage,
});

const TECHNICAL_AUDIT = ["user", "employee", "department", "setting", "seed", "job"];

export async function listAudit(ctx: Ctx, q: z.output<typeof zAudit>) {
  const scope = readableDeptIds(ctx.user);
  // Quản trị kỹ thuật chỉ xem nhật ký hệ thống và bảo mật, không xem nhật ký điểm KPI
  const technical = isAdmin(ctx.user) && scope !== null && !scope.length;
  const where: (SQL | undefined)[] = [
    technical ? inArray(auditEvents.entityType, TECHNICAL_AUDIT) : scope ? (scope.length ? inArray(auditEvents.departmentId, scope) : sql`false`) : undefined,
    q.departmentId ? eq(auditEvents.departmentId, q.departmentId) : undefined,
    q.actor ? ilike(auditEvents.actorLabel, `%${q.actor}%`) : undefined,
    q.entity ? eq(auditEvents.entityType, q.entity) : undefined,
    q.entityId ? eq(auditEvents.entityId, q.entityId) : undefined,
    q.action ? eq(auditEvents.action, q.action) : undefined,
    q.from ? gte(auditEvents.createdAt, fromVn(q.from)) : undefined,
    q.to ? lt(auditEvents.createdAt, fromVn(addDays(q.to, 1))) : undefined,
  ];
  const db = getDb();
  const [items, total] = await Promise.all([
    db.select().from(auditEvents).where(and(...where)).orderBy(desc(auditEvents.createdAt)).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    db.$count(auditEvents, and(...where)),
  ]);
  // Địa chỉ IP/thiết bị chỉ quản trị và lãnh đạo xem
  return { items: isApprover(ctx.user) || isAdmin(ctx.user) ? items : items.map((x) => ({ ...x, ip: null, userAgent: null })), total, page: q.page, pageSize: q.pageSize };
}

/* ---------- Checklist trước vận hành ---------- */
export async function checklist() {
  const db = getDb();
  const settings = await getSettings(db);
  const month = settings.pilotStartMonth ?? vnMonth();
  const today = vnDate();
  const [ds, jobCount, draftJobs, staff, targets, policy, policyDraft, leaders, managed, noBirth, defs] = await Promise.all([
    db.select().from(departments).where(eq(departments.isActive, true)).orderBy(departments.sortOrder),
    db.$count(jobs, eq(jobs.isArchived, false)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(jobs)
      .where(and(eq(jobs.isArchived, false), sql`NOT EXISTS (SELECT 1 FROM job_versions v WHERE v.job_id = ${jobs.id} AND v.approval_state = 'APPROVED' AND v.ruleset = 'KPI7')`)),
    db.$count(employees, eq(employees.employmentStatus, "ACTIVE")),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(employeeMonthTargets)
      .innerJoin(employees, eq(employees.id, employeeMonthTargets.employeeId))
      .where(and(eq(employeeMonthTargets.performanceMonth, month), eq(employeeMonthTargets.approvalState, "APPROVED"), eq(employees.employmentStatus, "ACTIVE"))),
    effectivePolicy(db, month),
    db.$count(kpiPolicies, inArray(kpiPolicies.approvalState, ["DRAFT", "PROPOSED"])),
    db.select({ id: users.id }).from(users).innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, "COMPANY_LEADER"))).where(eq(users.isActive, true)),
    db
      .selectDistinct({ d: userDepartmentScopes.departmentId })
      .from(userDepartmentScopes)
      .innerJoin(users, and(eq(users.id, userDepartmentScopes.userId), eq(users.isActive, true)))
      .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, "DEPARTMENT_MANAGER")))
      .where(and(sql`${userDepartmentScopes.effectiveFrom} <= ${today}`, or(isNull(userDepartmentScopes.effectiveUntil), gte(userDepartmentScopes.effectiveUntil, today)))),
    db.$count(employees, and(isNull(employees.birthDate), eq(employees.employmentStatus, "ACTIVE"))),
    listSettings(),
  ]);
  const role = (r: "OFFICE_HEAD" | "ACCOUNTANT") => db.select({ id: users.id }).from(users).innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleKey, r))).where(eq(users.isActive, true));
  const [heads, accountants] = [await role("OFFICE_HEAD"), await role("ACCOUNTANT")];
  const unmanaged = ds.filter((d) => !heads.length && !managed.some((m) => m.d === d.id)).map((d) => d.name);
  const drafts = draftJobs[0]!.n;
  const t = targets[0]!.n;
  const setting = (key: string) => defs.find((d) => d.key === key)!;
  return {
    month,
    items: [
      { code: "BLOCK-01", title: "Duyệt mã công việc dự thảo", done: drafts === 0, blocking: false, detail: `${jobCount - drafts}/${jobCount} mã được lãnh đạo duyệt theo quy tắc 7 nhóm; còn ${drafts} mã chờ duyệt (chỉ chặn việc giao các mã này).`, link: "/catalog?status=PENDING" },
      { code: "BLOCK-02", title: `Điểm KPI tối thiểu tháng ${month.slice(5)}/${month.slice(0, 4)}`, done: staff > 0 && t >= staff, blocking: true, detail: `${t}/${staff} nhân viên đã có mục tiêu được duyệt.`, link: `/admin/kpi-targets?month=${month}` },
      { code: "BLOCK-03", title: "Trưởng phòng Hành chính phụ trách 7 nhóm", done: !unmanaged.length, blocking: true, detail: unmanaged.length ? `Chưa có tài khoản Trưởng phòng Hành chính. Nhóm chưa có người phụ trách: ${unmanaged.join(", ")}.` : "Mọi nhóm đã có người phụ trách.", link: "/admin/users" },
      { code: "BLOCK-03", title: "Lãnh đạo ký duyệt", done: leaders.length > 0, blocking: true, detail: leaders.length ? `${leaders.length} tài khoản lãnh đạo đang hoạt động.` : "Chưa có tài khoản lãnh đạo.", link: "/admin/users" },
      { code: "CHÍNH SÁCH", title: "Chính sách KPI và ngưỡng ABC", done: !!policy, blocking: true, detail: policy ? `${policy.name} (v${policy.versionNo}) có hiệu lực từ tháng ${mm(policy.effectiveFromMonth)}.` : `Chưa có phiên bản được duyệt (${policyDraft} bản dự thảo).`, link: "/admin/kpi-settings" },
      { code: "BLOCK-04", title: setting("pilot_start_month").label, done: settings.pilotStartMonth !== null, blocking: true, detail: settings.pilotStartMonth ? `Từ tháng ${mm(settings.pilotStartMonth)} đến tháng ${mm(addMonths(settings.pilotStartMonth, 1))}.` : "Chưa chọn tháng bắt đầu.", link: null },
      { code: "BLOCK-05", title: "Vi phạm nghiêm trọng có ảnh hưởng xếp loại không", done: false, blocking: false, detail: "Quy chế chưa có danh sách. Phần mềm không tự đổi xếp loại theo vi phạm; cần chủ doanh nghiệp quyết định nếu muốn áp dụng.", link: null },
      { code: "BLOCK-06", title: setting("performance_month_rule").label, done: settings.monthRuleConfirmed, blocking: true, detail: settings.monthRuleConfirmed ? (settings.monthRule === "END_DATE" ? "Tháng của ngày kết thúc." : "Tháng của ngày bắt đầu.") : "Đang tạm dùng đề xuất: tháng của ngày kết thúc.", link: null },
      { code: "BLOCK-07", title: "Thời hạn khiếu nại", done: settings.appealSubmitDays !== null && settings.appealResolveDays !== null, blocking: false, detail: `Nộp: ${settings.appealSubmitDays ?? "chưa đặt"} ngày; giải quyết: ${settings.appealResolveDays ?? "chưa đặt"} ngày.`, link: null },
      { code: "BLOCK-08", title: "Chia tỷ phần khác chia đều", done: setting("custom_share_enabled").value !== null, blocking: false, detail: settings.customShareEnabled ? "Cho phép tỷ phần tùy chỉnh." : "Việc nhóm luôn chia đều.", link: null },
      { code: "BLOCK-09", title: "Tài khoản Kế toán", done: accountants.length > 0, blocking: false, detail: accountants.length ? `${accountants.length} tài khoản Kế toán, chỉ xem báo cáo đã phát hành.` : "Chưa có tài khoản Kế toán để xác nhận tiếp nhận báo cáo.", link: "/admin/users" },
      { code: "BLOCK-10", title: "Tính lương/thưởng từ KPI", done: false, blocking: false, detail: "Phần mềm chỉ xuất kết quả KPI, không tính tiền.", link: null },
      { code: "HỒ SƠ", title: "Ngày sinh nhân viên", done: noBirth === 0, blocking: false, detail: noBirth ? `${noBirth} hồ sơ chưa có ngày sinh (nguồn không cung cấp, không bắt buộc).` : "Đã đủ.", link: "/admin/employees" },
    ],
    settings: defs,
  };
}

export async function health() {
  await getDb().execute(sql`SELECT 1 FROM departments LIMIT 1`);
  return { status: "ok", time: new Date().toISOString() };
}

/** Thông tin tài khoản và quyền cho giao diện (quyền thật vẫn kiểm tra ở từng API). */
export async function me(ctx: Ctx, isDemo: boolean) {
  const u = ctx.user;
  const [dept] = u.employeeDepartmentId ? await getDb().select({ code: departments.code, mode: departments.planningMode }).from(departments).where(eq(departments.id, u.employeeDepartmentId)) : [];
  const planningMode = dept?.mode ?? null;
  return {
    id: u.id,
    employeeDepartmentCode: dept?.code ?? null,
    login: u.login,
    displayName: u.displayName,
    employeeId: u.employeeId,
    employeeDepartmentId: u.employeeDepartmentId,
    roles: u.roles,
    scopes: u.scopes,
    forcePasswordChange: u.forcePasswordChange,
    isDemo,
    can: { approve: isApprover(u), admin: isAdmin(u), manage: isApprover(u) || hasRole(u, "DEPARTMENT_MANAGER"), head: hasRole(u, "OFFICE_HEAD"), accounting: isAccountant(u) },
    planningMode,
  };
}
