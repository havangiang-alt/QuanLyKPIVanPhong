import { and, desc, eq, gte, inArray, lte, max, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  departments,
  employeeMonthTargets,
  employees,
  gradePolicies,
  kpiPolicies,
  monthlyReports,
  positions,
  targetDefaults,
  users,
  workPackages,
} from "@/db/schema";
import { assertThresholds, Decimal, gradeOf, KPI7, type PolicyParams } from "@/domain/kpi";
import { fmtMonth } from "@/lib/labels";
import { conflict, invalid, notFound, scopeDenied } from "@/lib/errors";
import { zDecimal, zMonth, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyRole } from "../audit";
import { approvalReason, assertApprover, assertManageDept, assertNotSelf, canReadDept, isApprover, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { assertPeriodsWritable } from "./period";

export type Policy = typeof kpiPolicies.$inferSelect;
export const policyParams = (p: Policy): PolicyParams => ({
  pointFactor: p.pointFactor,
  scaleFactors: p.scaleFactors,
  acceptanceRates: p.acceptanceRates,
  aMin: p.aMin,
  bMin: p.bMin,
  bonusCap: p.bonusCap,
  penaltyCap: p.penaltyCap,
});

/** Mỗi kỳ dùng đúng một phiên bản đã duyệt có tháng hiệu lực gần nhất. */
export async function effectivePolicy(conn: Conn, month: string): Promise<Policy | null> {
  const [p] = await conn
    .select()
    .from(kpiPolicies)
    .where(and(eq(kpiPolicies.approvalState, "APPROVED"), lte(kpiPolicies.effectiveFromMonth, month)))
    .orderBy(desc(kpiPolicies.effectiveFromMonth), desc(kpiPolicies.versionNo))
    .limit(1);
  return p ?? null;
}

export async function requirePolicy(conn: Conn, month: string): Promise<Policy> {
  const p = await effectivePolicy(conn, month);
  if (!p) throw conflict("UNAPPROVED_POLICY", `Chưa có chính sách KPI được phê duyệt có hiệu lực cho tháng ${fmtMonth(month)}.`);
  return p;
}

/** Để xem trước khi chưa duyệt: dùng bản dự thảo mới nhất, luôn kèm cờ approved=false. */
export async function policyForDisplay(conn: Conn, month: string): Promise<Policy & { approved: boolean }> {
  const p = await effectivePolicy(conn, month);
  if (p) return { ...p, approved: true };
  const [d] = await conn.select().from(kpiPolicies).orderBy(desc(kpiPolicies.versionNo)).limit(1);
  if (!d) throw conflict("UNAPPROVED_POLICY", "Chưa có dữ liệu chính sách KPI. Chạy nạp dữ liệu ban đầu.");
  return { ...d, approved: false };
}

/** Ngưỡng A/B/C áp dụng cho một nhóm: ngưỡng riêng đã duyệt nếu có, không thì theo chính sách KPI. */
export async function effectiveGrades(conn: Conn, departmentId: string, month: string, policy: Policy) {
  const [g] =
    policy.calcMode === "KPI7"
      ? await conn
          .select()
          .from(gradePolicies)
          .where(and(eq(gradePolicies.departmentId, departmentId), eq(gradePolicies.approvalState, "APPROVED"), lte(gradePolicies.effectiveFromMonth, month)))
          .orderBy(desc(gradePolicies.effectiveFromMonth), desc(gradePolicies.versionNo))
          .limit(1)
      : [];
  return g ? { aMin: g.aMin, bMin: g.bMin, gradeVersion: g.versionNo } : { aMin: policy.aMin, bMin: policy.bMin, gradeVersion: null };
}

/** Điểm quy đổi, hệ số quy mô và mức nghiệm thu đã thống nhất nên không nhập lại; chỉ ngưỡng xếp loại và trần cộng/trừ là quyết định theo phiên bản. */
export const zPolicy = z.object({
  name: zText(3, 200),
  effectiveFromMonth: zMonth,
  aMin: zDecimal,
  bMin: zDecimal,
  bonusCap: zDecimal.default("0"),
  penaltyCap: zDecimal.default("0"),
  note: zText(5, 2000),
});

export async function listPolicies() {
  const rows = await getDb()
    .select({ p: kpiPolicies, approver: users.displayName })
    .from(kpiPolicies)
    .leftJoin(users, eq(users.id, kpiPolicies.approvedBy))
    .orderBy(desc(kpiPolicies.versionNo));
  return rows.map((r) => ({
    ...r.p,
    approver: r.approver,
    samples: ["79.99", "80", "89.99", "90", "95", "105"].map((s) => ({ score: s, grade: gradeOf(s, r.p.aMin, r.p.bMin) })),
  }));
}

export async function createPolicy(ctx: Ctx, input: z.output<typeof zPolicy>) {
  assertThresholds(input.aMin, input.bMin);
  return getDb().transaction(async (tx) => {
    const [last] = await tx.select().from(kpiPolicies).orderBy(desc(kpiPolicies.versionNo)).limit(1);
    const [p] = await tx
      .insert(kpiPolicies)
      .values({
        ...input,
        calcMode: "KPI7",
        pointFactor: KPI7.pointFactor,
        scaleFactors: [...KPI7.scaleFactors],
        acceptanceRates: [...KPI7.acceptanceRates],
        policyCode: "KPI-7N",
        versionNo: (last?.versionNo ?? 0) + 1,
        approvalState: "PROPOSED",
        createdBy: ctx.user.id,
      })
      .returning();
    await audit(tx, ctx, { entity: "policy", entityId: p!.id, action: "PROPOSE", new: input });
    await notifyRole(tx, "COMPANY_LEADER", {
      type: "POLICY_PROPOSED",
      title: `Chính sách KPI phiên bản ${p!.versionNo} chờ phê duyệt`,
      url: "/admin/kpi-settings",
    });
    return p;
  });
}

export const zPolicyDecide = z.object({ effectiveMonth: zMonth.optional(), approve: z.boolean().default(true), reason: zOptText(1000) });

export async function decidePolicy(ctx: Ctx, id: string, input: z.output<typeof zPolicyDecide>) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, input.reason);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('kpi-policy', 0))`);
    const [p] = await tx.select().from(kpiPolicies).where(eq(kpiPolicies.id, id)).for("update");
    if (!p) throw notFound("Chính sách");
    if (p.approvalState !== "PROPOSED" && p.approvalState !== "DRAFT")
      throw conflict("ALREADY_DECIDED", "Phiên bản này đã được xử lý.");
    if (!input.approve) {
      await tx.update(kpiPolicies).set({ approvalState: "REJECTED" }).where(eq(kpiPolicies.id, id));
      await audit(tx, ctx, { entity: "policy", entityId: id, action: "REJECT", reason });
      return;
    }
    if (p.calcMode !== "KPI7")
      throw conflict("LEGACY_POLICY_CLOSED", "Quy chế 5 bộ phận chỉ giữ để tra cứu kỳ cũ, không phê duyệt cho kỳ mới. Dùng chính sách 7 nhóm.");
    const month = input.effectiveMonth ?? p.effectiveFromMonth;
    if (!month) throw invalid("EFFECTIVE_MONTH_REQUIRED", "Chọn tháng bắt đầu hiệu lực.");
    const [locked] = await tx.select({ m: max(monthlyReports.performanceMonth) }).from(monthlyReports).where(eq(monthlyReports.status, "LOCKED"));
    if (locked?.m && month <= locked.m)
      throw conflict("PERIOD_LOCKED", `Kỳ ${locked.m} đã khóa; chính sách mới chỉ áp dụng cho kỳ sau đó.`);
    await tx
      .update(kpiPolicies)
      .set({ approvalState: "RETIRED" })
      .where(and(eq(kpiPolicies.approvalState, "APPROVED"), eq(kpiPolicies.effectiveFromMonth, month)));
    // Đổi công thức giữa chừng một tháng đã giao việc sẽ trộn hai cách tính
    const mixed = await tx.$count(workPackages, and(gte(workPackages.performanceMonth, month), eq(workPackages.publishState, "PUBLISHED"), ne(workPackages.calcMode, p.calcMode), ne(workPackages.status, "DA_HUY")));
    if (mixed) throw conflict("MIXED_CALC_MODE", `Từ tháng ${fmtMonth(month)} đã có ${mixed} việc giao theo quy chế cũ. Chọn tháng bắt đầu sau các việc này.`);
    await tx
      .update(kpiPolicies)
      .set({ approvalState: "APPROVED", effectiveFromMonth: month, approvedBy: ctx.user.id, approvedAt: new Date() })
      .where(eq(kpiPolicies.id, id));
    await audit(tx, ctx, {
      entity: "policy",
      entityId: id,
      action: "APPROVE",
      new: { versionNo: p.versionNo, effectiveMonth: month, aMin: p.aMin, bMin: p.bMin },
      reason,
    });
  });
}

/* ---------- Ngưỡng A/B/C theo nhóm ---------- */
export const zGradePolicy = z.object({ departmentId: z.guid(), effectiveFromMonth: zMonth, aMin: zDecimal, bMin: zDecimal, note: zText(5, 1000) });

export async function listGradePolicies() {
  const rows = await getDb()
    .select({ g: gradePolicies, departmentName: departments.name, approver: users.displayName })
    .from(gradePolicies)
    .innerJoin(departments, eq(departments.id, gradePolicies.departmentId))
    .leftJoin(users, eq(users.id, gradePolicies.approvedBy))
    .orderBy(departments.sortOrder, desc(gradePolicies.versionNo));
  return rows.map((r) => ({ ...r.g, departmentName: r.departmentName, approver: r.approver }));
}

export async function createGradePolicy(ctx: Ctx, input: z.output<typeof zGradePolicy>) {
  assertThresholds(input.aMin, input.bMin);
  return getDb().transaction(async (tx) => {
    const [d] = await tx.select().from(departments).where(eq(departments.id, input.departmentId)).for("update");
    if (!d) throw notFound("Nhóm");
    const [last] = await tx.select({ v: max(gradePolicies.versionNo) }).from(gradePolicies).where(eq(gradePolicies.departmentId, d.id));
    const [g] = await tx.insert(gradePolicies).values({ ...input, versionNo: (last?.v ?? 0) + 1, createdBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "grade_policy", entityId: g!.id, departmentId: d.id, action: "PROPOSE", new: input });
    await notifyRole(tx, "COMPANY_LEADER", { type: "POLICY_PROPOSED", title: `Ngưỡng xếp loại nhóm ${d.name} chờ phê duyệt`, url: "/admin/kpi-settings" });
    return g;
  });
}

export async function decideGradePolicy(ctx: Ctx, id: string, approve: boolean, rawReason: string | null) {
  const reason = approvalReason(ctx.user, rawReason);
  return getDb().transaction(async (tx) => {
    const [g] = await tx.select().from(gradePolicies).where(eq(gradePolicies.id, id)).for("update");
    if (!g) throw notFound("Ngưỡng xếp loại");
    if (g.approvalState !== "PROPOSED") throw conflict("ALREADY_DECIDED", "Phiên bản này đã được xử lý.");
    if (approve) {
      const [locked] = await tx.select({ m: max(monthlyReports.performanceMonth) }).from(monthlyReports).where(and(eq(monthlyReports.status, "LOCKED"), eq(monthlyReports.departmentId, g.departmentId)));
      if (locked?.m && g.effectiveFromMonth <= locked.m) throw conflict("PERIOD_LOCKED", `Kỳ ${fmtMonth(locked.m)} của nhóm đã khóa; ngưỡng mới chỉ áp dụng cho kỳ sau đó.`);
    }
    await tx.update(gradePolicies).set(approve ? { approvalState: "APPROVED", approvedBy: ctx.user.id, approvedAt: new Date() } : { approvalState: "REJECTED" }).where(eq(gradePolicies.id, id));
    await audit(tx, ctx, { entity: "grade_policy", entityId: id, departmentId: g.departmentId, action: approve ? "APPROVE" : "REJECT", new: { versionNo: g.versionNo, aMin: g.aMin, bMin: g.bMin, month: g.effectiveFromMonth }, reason });
  });
}

/* ---------- Điểm KPI tối thiểu T ---------- */
export const zTargetDefault = z.object({
  departmentId: z.guid(),
  positionName: zOptText(150),
  monthlyPoints: zDecimal,
  effectiveFromMonth: zMonth,
  note: zOptText(1000),
});

export async function listTargetDefaults() {
  const rows = await getDb()
    .select({ d: targetDefaults, departmentName: departments.name, approver: users.displayName })
    .from(targetDefaults)
    .innerJoin(departments, eq(departments.id, targetDefaults.departmentId))
    .leftJoin(users, eq(users.id, targetDefaults.approvedBy))
    .orderBy(departments.sortOrder, desc(targetDefaults.createdAt));
  return rows.map((r) => ({ ...r.d, departmentName: r.departmentName, approver: r.approver }));
}

const assertPositive = (v: string) => {
  if (new Decimal(v).lte(0)) throw invalid("TARGET_INVALID", "Điểm KPI tối thiểu phải lớn hơn 0.");
};

export async function createTargetDefault(ctx: Ctx, input: z.output<typeof zTargetDefault>) {
  assertPositive(input.monthlyPoints);
  return getDb().transaction(async (tx) => {
    if (input.positionName) {
      const [p] = await tx
        .select()
        .from(positions)
        .where(and(eq(positions.departmentId, input.departmentId), eq(positions.name, input.positionName)));
      if (!p) throw invalid("INVALID_POSITION", "Chức danh không thuộc bộ phận.");
    }
    const [d] = await tx.insert(targetDefaults).values({ ...input, createdBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "target_default", entityId: d!.id, departmentId: input.departmentId, action: "PROPOSE", new: input });
    return d;
  });
}

export async function decideTargetDefault(ctx: Ctx, id: string, approve: boolean, rawReason: string | null) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason);
  return getDb().transaction(async (tx) => {
    const [d] = await tx.select().from(targetDefaults).where(eq(targetDefaults.id, id)).for("update");
    if (!d) throw notFound("Mức mặc định");
    if (d.approvalState !== "PROPOSED") throw conflict("ALREADY_DECIDED", "Mức mặc định này đã được xử lý.");
    await tx
      .update(targetDefaults)
      .set({ approvalState: approve ? "APPROVED" : "REJECTED", approvedBy: ctx.user.id, approvedAt: new Date() })
      .where(eq(targetDefaults.id, id));
    await audit(tx, ctx, {
      entity: "target_default",
      entityId: id,
      departmentId: d.departmentId,
      action: approve ? "APPROVE" : "REJECT",
      new: { monthlyPoints: d.monthlyPoints, positionName: d.positionName, effectiveFromMonth: d.effectiveFromMonth },
      reason,
    });
  });
}

/** Ưu tiên: mặc định vị trí > mặc định bộ phận (override người–tháng được xét trước ở nơi gọi). */
export function resolveDefault(
  defaults: (typeof targetDefaults.$inferSelect)[],
  e: { departmentId: string; jobTitle: string },
  month: string,
) {
  const usable = defaults
    .filter((d) => d.approvalState === "APPROVED" && d.departmentId === e.departmentId && d.effectiveFromMonth <= month)
    .sort((a, b) => b.effectiveFromMonth.localeCompare(a.effectiveFromMonth) || b.createdAt.getTime() - a.createdAt.getTime());
  return usable.find((d) => d.positionName === e.jobTitle) ?? usable.find((d) => !d.positionName) ?? null;
}

export async function listTargets(ctx: Ctx, month: string, departmentId?: string) {
  const u = ctx.user;
  if (departmentId && !canReadDept(u, departmentId)) throw scopeDenied();
  const scope = departmentId ? [departmentId] : readableDeptIds(u);
  if (scope && !scope.length) throw scopeDenied();
  const db = getDb();
  const [emps, targets, defaults] = await Promise.all([
    db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        jobTitle: employees.jobTitle,
        departmentId: employees.departmentId,
        departmentName: departments.name,
      })
      .from(employees)
      .innerJoin(departments, eq(departments.id, employees.departmentId))
      .where(and(scope ? inArray(employees.departmentId, scope) : undefined, inArray(employees.employmentStatus, ["ACTIVE", "LEAVE"])))
      .orderBy(departments.sortOrder, employees.employeeCode),
    db
      .select({ t: employeeMonthTargets, approver: users.displayName })
      .from(employeeMonthTargets)
      .leftJoin(users, eq(users.id, employeeMonthTargets.approvedBy))
      .where(eq(employeeMonthTargets.performanceMonth, month))
      .orderBy(desc(employeeMonthTargets.versionNo)),
    db.select().from(targetDefaults),
  ]);
  return {
    month,
    items: emps.map((e) => {
      const mine = targets.filter((x) => x.t.employeeId === e.id).map((x) => ({ ...x.t, approver: x.approver }));
      const s = resolveDefault(defaults, e, month);
      return {
        ...e,
        approved: mine.find((t) => t.approvalState === "APPROVED") ?? null,
        pending: mine.find((t) => t.approvalState === "PROPOSED") ?? null,
        history: mine,
        suggestion: s ? { id: s.id, monthlyPoints: s.monthlyPoints, source: s.positionName ?? "Bộ phận" } : null,
      };
    }),
  };
}

export const zTargetPut = z.object({ monthlyPoints: zDecimal, reason: zOptText(1000) });

const targetOf = (employeeId: string, month: string) =>
  and(eq(employeeMonthTargets.employeeId, employeeId), eq(employeeMonthTargets.performanceMonth, month));

export async function proposeTargetTx(
  tx: Conn,
  ctx: Ctx,
  employeeId: string,
  month: string,
  input: { monthlyPoints: string; reason: string | null; derivedFromDefaultId?: string },
) {
  assertPositive(input.monthlyPoints);
  const [e] = await tx.select().from(employees).where(eq(employees.id, employeeId));
  if (!e) throw notFound("Nhân sự");
  assertManageDept(ctx.user, e.departmentId);
  await assertPeriodsWritable(tx, null, [e.id], month, isApprover(ctx.user));
  const history = await tx.select().from(employeeMonthTargets).where(targetOf(employeeId, month)).orderBy(desc(employeeMonthTargets.versionNo));
  const approved = history.find((t) => t.approvalState === "APPROVED");
  if (approved && !input.reason) throw invalid("REASON_REQUIRED", "Đã có mục tiêu được duyệt; thay đổi phải ghi lý do.");
  if (approved && new Decimal(approved.monthlyPoints).eq(input.monthlyPoints))
    throw invalid("NO_CHANGE", "Giá trị trùng với mục tiêu đang có hiệu lực.");
  await tx
    .update(employeeMonthTargets)
    .set({ approvalState: "RETIRED" })
    .where(and(targetOf(employeeId, month), eq(employeeMonthTargets.approvalState, "PROPOSED")));
  const [t] = await tx
    .insert(employeeMonthTargets)
    .values({
      employeeId,
      performanceMonth: month,
      versionNo: (history[0]?.versionNo ?? 0) + 1,
      monthlyPoints: input.monthlyPoints,
      derivedFromDefaultId: input.derivedFromDefaultId ?? null,
      reason: input.reason,
      createdBy: ctx.user.id,
    })
    .returning();
  await audit(tx, ctx, {
    entity: "target",
    entityId: t!.id,
    departmentId: e.departmentId,
    action: "PROPOSE",
    old: approved ? { monthlyPoints: approved.monthlyPoints } : undefined,
    new: { employeeCode: e.employeeCode, month, monthlyPoints: input.monthlyPoints },
    reason: input.reason,
  });
  return t!;
}

export const proposeTarget = (ctx: Ctx, employeeId: string, month: string, input: z.output<typeof zTargetPut>) =>
  getDb().transaction((tx) => proposeTargetTx(tx, ctx, employeeId, month, input));

export async function approveTargetTx(tx: Conn, ctx: Ctx, id: string, reason: string | null) {
  const [row] = await tx
    .select({ t: employeeMonthTargets, e: employees })
    .from(employeeMonthTargets)
    .innerJoin(employees, eq(employees.id, employeeMonthTargets.employeeId))
    .where(eq(employeeMonthTargets.id, id))
    .for("update");
  if (!row) throw notFound("Mục tiêu");
  if (row.t.approvalState !== "PROPOSED") throw conflict("ALREADY_DECIDED", "Mục tiêu này đã được xử lý.");
  assertNotSelf(ctx.user, row.e.id);
  await assertPeriodsWritable(tx, null, [row.e.id], row.t.performanceMonth, true);
  const [old] = await tx
    .update(employeeMonthTargets)
    .set({ approvalState: "RETIRED" })
    .where(and(targetOf(row.e.id, row.t.performanceMonth), eq(employeeMonthTargets.approvalState, "APPROVED")))
    .returning();
  await tx
    .update(employeeMonthTargets)
    .set({ approvalState: "APPROVED", approvedBy: ctx.user.id, approvedAt: new Date() })
    .where(eq(employeeMonthTargets.id, id));
  await audit(tx, ctx, {
    entity: "target",
    entityId: id,
    departmentId: row.e.departmentId,
    action: "APPROVE",
    old: old ? { monthlyPoints: old.monthlyPoints } : undefined,
    new: { employeeCode: row.e.employeeCode, month: row.t.performanceMonth, monthlyPoints: row.t.monthlyPoints },
    reason,
  });
  await notifyEmployees(tx, [row.e.id], {
    type: "TARGET_APPROVED",
    title: `Điểm KPI tối thiểu tháng ${fmtMonth(row.t.performanceMonth)} đã được duyệt`,
    url: "/my/kpi",
  });
}

export async function decideTargets(ctx: Ctx, ids: string[], approve: boolean, rawReason: string | null) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason);
  if (!approve && !reason) throw invalid("REASON_REQUIRED", "Từ chối phải ghi lý do.");
  return getDb().transaction(async (tx) => {
    for (const id of ids) {
      if (approve) {
        await approveTargetTx(tx, ctx, id, reason);
        continue;
      }
      const [t] = await tx
        .update(employeeMonthTargets)
        .set({ approvalState: "REJECTED" })
        .where(and(eq(employeeMonthTargets.id, id), eq(employeeMonthTargets.approvalState, "PROPOSED")))
        .returning();
      if (!t) throw conflict("ALREADY_DECIDED", "Mục tiêu này đã được xử lý.");
      await audit(tx, ctx, {
        entity: "target",
        entityId: id,
        action: "REJECT",
        new: { month: t.performanceMonth, monthlyPoints: t.monthlyPoints },
        reason,
      });
    }
    return { processed: ids.length };
  });
}

/** Lập đề xuất T từ mức mặc định đã duyệt cho những người chưa có; không có mặc định thì bỏ qua, không tự sinh số. */
export async function proposeFromDefaults(ctx: Ctx, month: string, departmentId: string) {
  const open = (await listTargets(ctx, month, departmentId)).items.filter((x) => !x.approved && !x.pending);
  const todo = open.filter((x) => x.suggestion);
  await getDb().transaction(async (tx) => {
    for (const x of todo)
      await proposeTargetTx(tx, ctx, x.id, month, {
        monthlyPoints: x.suggestion!.monthlyPoints,
        reason: `Theo mặc định: ${x.suggestion!.source}`,
        derivedFromDefaultId: x.suggestion!.id,
      });
  });
  return { proposed: todo.length, missing: open.length - todo.length };
}
