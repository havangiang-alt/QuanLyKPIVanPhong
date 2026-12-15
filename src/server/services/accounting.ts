/** Cổng Kế toán: chỉ báo cáo đã phát hành, xác nhận theo từng phiên bản, so sánh phiên bản thay thế. Không tính lương. */
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { departments, monthlyReports, reportDeliveries, users } from "@/db/schema";
import { DELIVERY_STATUSES } from "@/domain/constants";
import { Decimal } from "@/domain/kpi";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { zMonth, zOptText } from "../api";
import { audit, notifyRole } from "../audit";
import { canReadDept, isAccountant, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { loadLocked, type ScoreRow } from "./monthly";

export const zOfficialQuery = z.object({ month: zMonth.optional() });
export const zDelivery = z.object({ status: z.enum(DELIVERY_STATUSES), note: zOptText(1000) });
const PUBLISHED: ("LOCKED" | "SUPERSEDED")[] = ["LOCKED", "SUPERSEDED"];

export async function listOfficial(ctx: Ctx, q: z.output<typeof zOfficialQuery>) {
  const scope = isAccountant(ctx.user) ? null : readableDeptIds(ctx.user);
  if (scope && !scope.length) throw forbidden();
  const db = getDb();
  const rows = await db
    .select({
      id: monthlyReports.id,
      reportCode: monthlyReports.reportCode,
      departmentId: monthlyReports.departmentId,
      departmentName: departments.name,
      month: monthlyReports.performanceMonth,
      version: monthlyReports.reportVersion,
      status: monthlyReports.status,
      lockedAt: monthlyReports.lockedAt,
      sha256: monthlyReports.reportSha256,
      replacesReportId: monthlyReports.replacesReportId,
      revisionReason: monthlyReports.revisionReason,
      approvedBy: users.displayName,
    })
    .from(monthlyReports)
    .innerJoin(departments, eq(departments.id, monthlyReports.departmentId))
    .leftJoin(users, eq(users.id, monthlyReports.approvedBy))
    .where(and(inArray(monthlyReports.status, PUBLISHED), scope ? inArray(monthlyReports.departmentId, scope) : undefined, q.month ? eq(monthlyReports.performanceMonth, q.month) : undefined))
    .orderBy(desc(monthlyReports.performanceMonth), departments.sortOrder, desc(monthlyReports.reportVersion))
    .limit(500);
  const ds = rows.length
    ? await db.select({ d: reportDeliveries, name: users.displayName }).from(reportDeliveries).innerJoin(users, eq(users.id, reportDeliveries.accountantId)).where(inArray(reportDeliveries.reportVersionId, rows.map((r) => r.id)))
    : [];
  return {
    canAcknowledge: isAccountant(ctx.user),
    items: rows.map((r) => ({
      ...r,
      deliveries: ds.filter((x) => x.d.reportVersionId === r.id).map((x) => ({ ...x.d, accountantName: x.name })),
      mine: ds.find((x) => x.d.reportVersionId === r.id && x.d.accountantId === ctx.user.id)?.d ?? null,
      /** Bản trước đã được Kế toán dùng: cần kiểm tra chênh lệch, phần mềm không tự sửa lương */
      needsReconciliation: ds.some((x) => x.d.reportVersionId === r.replacesReportId && ["PROCESSED", "PROCESSING"].includes(x.d.processingStatus)),
    })),
  };
}

async function officialReport(ctx: Ctx, id: string) {
  const [r] = await getDb().select().from(monthlyReports).where(and(eq(monthlyReports.id, id), inArray(monthlyReports.status, PUBLISHED)));
  // Bản chưa phát hành trả 404 để không lộ sự tồn tại
  if (!r || !(isAccountant(ctx.user) || canReadDept(ctx.user, r.departmentId))) throw notFound("Báo cáo chính thức");
  return r;
}

const brief = (r: ScoreRow) => ({
  employeeId: r.employeeId,
  employeeCode: r.employeeCode,
  fullName: r.fullName,
  jobTitle: r.jobTitle,
  target: r.target,
  awarded: r.awardedPoints,
  kpi: r.kpi,
  grade: r.grade as string | null,
  evaluation: (r.evaluation ?? "EVALUATED") as string,
});
type Brief = ReturnType<typeof brief>;
const equal = (a: string | null, b: string | null) => (a === null || b === null ? a === b : new Decimal(a).eq(b));
const changed = (a: Brief, b: Brief) => !equal(a.kpi, b.kpi) || !equal(a.target, b.target) || !equal(a.awarded, b.awarded) || a.grade !== b.grade || a.evaluation !== b.evaluation;

/** Bản tổng hợp cho Kế toán: không có chi tiết công việc, minh chứng hay lý do cá nhân. */
export async function getOfficial(ctx: Ctx, id: string) {
  const r = await officialReport(ctx, id);
  const db = getDb();
  const { payload, sha256 } = await loadLocked(db, id);
  const rows = payload.sheet.rows.map(brief);
  const old = r.replacesReportId ? (await loadLocked(db, r.replacesReportId)).payload.sheet.rows.map(brief) : null;
  const changes = old
    ? [...new Map([...old, ...rows].map((x) => [x.employeeId, x])).values()]
        .map((x) => ({ employeeId: x.employeeId, employeeCode: x.employeeCode, fullName: x.fullName, before: old.find((o) => o.employeeId === x.employeeId) ?? null, after: rows.find((n) => n.employeeId === x.employeeId) ?? null }))
        .filter((x) => !x.before || !x.after || changed(x.before, x.after))
    : [];
  const meta = (await listOfficial(ctx, { month: r.performanceMonth })).items.find((x) => x.id === id)!;
  const { policy, totals } = payload.sheet;
  return { ...meta, sha256, policy: { code: policy.code, versionNo: policy.versionNo, aMin: policy.aMin, bMin: policy.bMin }, totals, rows, replacesReportCode: payload.replacesReportCode, changes };
}

/** Mỗi phiên bản phải được xác nhận riêng; xác nhận V1 không có giá trị cho V2. */
export async function acknowledgeReport(ctx: Ctx, id: string) {
  const r = await officialReport(ctx, id);
  return getDb().transaction(async (tx) => {
    const [d] = await tx.insert(reportDeliveries).values({ reportVersionId: id, accountantId: ctx.user.id }).onConflictDoNothing().returning();
    if (!d) throw conflict("ALREADY_ACKNOWLEDGED", "Anh/chị đã xác nhận tiếp nhận phiên bản này.");
    await audit(tx, ctx, { entity: "report_delivery", entityId: id, departmentId: r.departmentId, action: "ACKNOWLEDGE", new: { reportCode: r.reportCode } });
    return d;
  });
}

export async function setDelivery(ctx: Ctx, id: string, input: z.output<typeof zDelivery>) {
  const r = await officialReport(ctx, id);
  if (input.status === "NO_ADJUSTMENT" && (input.note?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Ghi lý do không cần điều chỉnh (tối thiểu 5 ký tự).");
  return getDb().transaction(async (tx) => {
    const where = and(eq(reportDeliveries.reportVersionId, id), eq(reportDeliveries.accountantId, ctx.user.id));
    const [old] = await tx.select().from(reportDeliveries).where(where).for("update");
    if (!old) throw conflict("NOT_ACKNOWLEDGED", "Xác nhận tiếp nhận phiên bản này trước khi cập nhật xử lý.");
    await tx.update(reportDeliveries).set({ processingStatus: input.status, note: input.note, updatedAt: new Date() }).where(where);
    await audit(tx, ctx, { entity: "report_delivery", entityId: id, departmentId: r.departmentId, action: "PROCESSING", old: { status: old.processingStatus }, new: { status: input.status, reportCode: r.reportCode }, reason: input.note });
    if (r.status === "SUPERSEDED" && input.status === "PROCESSED") await notifyRole(tx, "OFFICE_HEAD", { type: "REPORT_OFFICIAL", priority: "IMPORTANT", title: `Kế toán đã xử lý bản đã bị thay thế: ${r.reportCode}`, url: "/accounting" });
  });
}
