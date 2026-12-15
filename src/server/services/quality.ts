/** Kiểm tra chất lượng: kế hoạch, người được ủy quyền, lỗi và khắc phục. Không có chức năng sửa điểm KPI. */
import { and, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, employees, qualityFindings, qualityInspections, taskAssignments, users, workPackages } from "@/db/schema";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { zDate, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers } from "../audit";
import { canReadDept, managesDept, readableDeptIds } from "../authz";
import type { Ctx } from "../session";
import { zSeverity } from "./shifts";

export const zInspection = z.object({ departmentId: z.guid(), area: zText(3, 250), checklist: z.array(zText(2, 300)).min(1, "Nhập ít nhất một mục kiểm tra").max(40), inspectorId: z.guid(), plannedDate: zDate });
export const zFinding = z.object({ departmentId: z.guid(), workPackageId: z.guid().nullish(), responsibleId: z.guid().nullish(), description: zText(5, 3000), severity: zSeverity, dueDate: zDate.nullish() });
export const zInspectionDone = z.object({
  results: z.array(z.object({ text: zText(2, 300), passed: z.boolean(), note: zOptText(500) })).max(40),
  note: zOptText(2000),
  findings: z.array(zFinding.omit({ departmentId: true })).max(30).default([]),
});
export const zFindingAct = z.object({ action: z.enum(["REMEDIATE", "CLOSE", "REOPEN", "DISMISS"]), note: zText(5, 3000), rootCause: zOptText(2000) });

function assertHead(ctx: Ctx, d: string) {
  if (managesDept(ctx.user, d)) return;
  throw canReadDept(ctx.user, d) ? forbidden("Chỉ Trưởng phòng Hành chính hoặc phụ trách nhóm được thực hiện.") : notFound("Nội dung kiểm tra");
}
const NOBODY = "00000000-0000-0000-0000-000000000000";

export async function listQuality(ctx: Ctx) {
  const db = getDb();
  const scope = readableDeptIds(ctx.user);
  const me = ctx.user.employeeId ?? NOBODY;
  const visible = (inScope: (ids: string[]) => SQL, mine: SQL | undefined) => (scope === null ? undefined : or(scope.length ? inScope(scope) : undefined, mine));
  const [inspections, findings] = await Promise.all([
    db
      .select({ i: qualityInspections, departmentName: departments.name, inspectorName: employees.fullName })
      .from(qualityInspections)
      .innerJoin(departments, eq(departments.id, qualityInspections.departmentId))
      .innerJoin(employees, eq(employees.id, qualityInspections.inspectorId))
      .where(visible((ids) => inArray(qualityInspections.departmentId, ids), eq(qualityInspections.inspectorId, me)))
      .orderBy(desc(qualityInspections.plannedDate))
      .limit(200),
    db
      .select({ f: qualityFindings, departmentName: departments.name, responsibleName: employees.fullName, taskTitle: workPackages.title, reportedByName: users.displayName })
      .from(qualityFindings)
      .innerJoin(departments, eq(departments.id, qualityFindings.departmentId))
      .innerJoin(users, eq(users.id, qualityFindings.reportedBy))
      .leftJoin(employees, eq(employees.id, qualityFindings.responsibleId))
      .leftJoin(workPackages, eq(workPackages.id, qualityFindings.workPackageId))
      .where(visible((ids) => inArray(qualityFindings.departmentId, ids), or(eq(qualityFindings.responsibleId, me), eq(qualityFindings.reportedBy, ctx.user.id))))
      .orderBy(desc(qualityFindings.createdAt))
      .limit(300),
  ]);
  return {
    inspections: inspections.map(({ i, ...r }) => ({ ...i, ...r, isMine: i.inspectorId === me, canManage: managesDept(ctx.user, i.departmentId) })),
    findings: findings.map(({ f, ...r }) => ({ ...f, ...r, isMine: f.responsibleId === me, canManage: managesDept(ctx.user, f.departmentId) && f.responsibleId !== me })),
  };
}

export async function planInspection(ctx: Ctx, input: z.output<typeof zInspection>) {
  assertHead(ctx, input.departmentId);
  return getDb().transaction(async (tx) => {
    const [e] = await tx.select().from(employees).where(eq(employees.id, input.inspectorId));
    if (!e || e.employmentStatus !== "ACTIVE" || !canReadDept(ctx.user, e.departmentId)) throw invalid("INVALID_INSPECTOR", "Người kiểm tra không hợp lệ.");
    const [i] = await tx.insert(qualityInspections).values({ ...input, createdBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "inspection", entityId: i!.id, departmentId: input.departmentId, action: "PLAN", new: { area: input.area, inspector: e.employeeCode, plannedDate: input.plannedDate } });
    await notifyEmployees(tx, [e.id], { type: "INSPECTION", title: `Được ủy quyền kiểm tra: ${input.area}`, url: "/quality" });
    return { id: i!.id };
  });
}

async function checkSubject(conn: Conn, departmentId: string, f: { workPackageId?: string | null; responsibleId?: string | null }) {
  if (f.workPackageId) {
    const [p] = await conn.select().from(workPackages).where(eq(workPackages.id, f.workPackageId));
    if (!p || p.departmentId !== departmentId || p.publishState !== "PUBLISHED") throw invalid("TASK_GROUP_MISMATCH", "Công việc không thuộc nhóm được kiểm tra.");
    if (f.responsibleId && !(await conn.$count(taskAssignments, and(eq(taskAssignments.workPackageId, p.id), eq(taskAssignments.employeeId, f.responsibleId))))) throw invalid("RESPONSIBLE_MISMATCH", "Người khắc phục không tham gia công việc này.");
  } else if (f.responsibleId) {
    const [e] = await conn.select().from(employees).where(eq(employees.id, f.responsibleId));
    if (e?.departmentId !== departmentId) throw invalid("RESPONSIBLE_MISMATCH", "Người khắc phục không thuộc nhóm.");
  }
}
const tellResponsible = async (conn: Conn, id: string | null | undefined, title: string, body: string) => {
  if (id) await notifyEmployees(conn, [id], { type: "FINDING", priority: "IMPORTANT", title, body: body.slice(0, 300), url: "/quality" });
};

/** Người kiểm tra chỉ hoàn thành đúng lượt được giao; không kiểm tra việc của chính mình. */
export async function completeInspection(ctx: Ctx, id: string, input: z.output<typeof zInspectionDone>) {
  return getDb().transaction(async (tx) => {
    const [i] = await tx.select().from(qualityInspections).where(eq(qualityInspections.id, id)).for("update");
    const inspector = !!i && i.inspectorId === ctx.user.employeeId;
    if (!i || !(inspector || canReadDept(ctx.user, i.departmentId))) throw notFound("Lượt kiểm tra");
    if (!inspector) throw forbidden("Chỉ người được ủy quyền được ghi kết quả lượt kiểm tra này.", "NOT_INSPECTOR");
    if (i.status !== "PLANNED") throw conflict("INVALID_TRANSITION", "Lượt kiểm tra đã kết thúc.");
    const missing = i.checklist.filter((t) => !input.results.some((r) => r.text === t));
    if (missing.length) throw invalid("CHECKLIST_INCOMPLETE", `Chưa kiểm tra: ${missing.join("; ")}`);
    for (const f of input.findings) {
      if (f.responsibleId === i.inspectorId) throw forbidden("Người kiểm tra không được kiểm tra việc của chính mình.", "SELF_DECISION_DENIED");
      await checkSubject(tx, i.departmentId, f);
      await tx.insert(qualityFindings).values({ ...f, departmentId: i.departmentId, inspectionId: id, reportedBy: ctx.user.id });
      await tellResponsible(tx, f.responsibleId, "Có nội dung cần khắc phục", f.description);
    }
    await tx.update(qualityInspections).set({ status: "DONE", results: input.results, note: input.note, completedAt: new Date() }).where(eq(qualityInspections.id, id));
    const failed = input.results.filter((r) => !r.passed).length;
    await audit(tx, ctx, { entity: "inspection", entityId: id, departmentId: i.departmentId, action: "COMPLETE", new: { failed, findings: input.findings.length } });
    if (failed || input.findings.length) await notifyManagers(tx, i.departmentId, { type: "FINDING", title: `Kiểm tra ${i.area}: ${failed} mục không đạt`, body: input.note ?? undefined, url: "/quality" });
  });
}

export async function cancelInspection(ctx: Ctx, id: string, reason: string) {
  return getDb().transaction(async (tx) => {
    const [i] = await tx.select().from(qualityInspections).where(eq(qualityInspections.id, id)).for("update");
    if (!i) throw notFound("Lượt kiểm tra");
    assertHead(ctx, i.departmentId);
    if (i.status !== "PLANNED") throw conflict("INVALID_TRANSITION", "Lượt kiểm tra đã kết thúc.");
    await tx.update(qualityInspections).set({ status: "CANCELLED", note: reason }).where(eq(qualityInspections.id, id));
    await audit(tx, ctx, { entity: "inspection", entityId: id, departmentId: i.departmentId, action: "CANCEL", reason });
  });
}

export async function createFinding(ctx: Ctx, input: z.output<typeof zFinding>) {
  assertHead(ctx, input.departmentId);
  return getDb().transaction(async (tx) => {
    await checkSubject(tx, input.departmentId, input);
    const [f] = await tx.insert(qualityFindings).values({ ...input, reportedBy: ctx.user.id }).returning();
    await audit(tx, ctx, { entity: "finding", entityId: f!.id, departmentId: input.departmentId, action: "CREATE", new: { severity: input.severity, workPackageId: input.workPackageId ?? null }, reason: input.description });
    await tellResponsible(tx, input.responsibleId, "Có nội dung cần khắc phục", input.description);
    return { id: f!.id };
  });
}

/** Người chịu trách nhiệm khắc phục, trưởng phòng xác nhận. Khắc phục lỗi của mình không sinh thêm điểm. */
export async function actOnFinding(ctx: Ctx, id: string, input: z.output<typeof zFindingAct>) {
  return getDb().transaction(async (tx) => {
    const [f] = await tx.select().from(qualityFindings).where(eq(qualityFindings.id, id)).for("update");
    const mine = !!f?.responsibleId && f.responsibleId === ctx.user.employeeId;
    if (!f || !(mine || canReadDept(ctx.user, f.departmentId))) throw notFound("Nội dung khắc phục");
    if (!mine) assertHead(ctx, f.departmentId);
    if (input.action === "REMEDIATE") {
      if (f.status !== "OPEN") throw conflict("INVALID_TRANSITION", "Nội dung không ở trạng thái chờ khắc phục.");
      await tx.update(qualityFindings).set({ status: "REMEDIATED", remediation: input.note, rootCause: input.rootCause }).where(eq(qualityFindings.id, id));
      await notifyManagers(tx, f.departmentId, { type: "FINDING", title: "Đã khắc phục, chờ xác nhận", body: f.description.slice(0, 200), url: "/quality" });
    } else {
      if (mine) throw forbidden("Không tự xác nhận nội dung mình phải khắc phục.", "SELF_DECISION_DENIED");
      if (!(f.status === "REMEDIATED" || (input.action === "DISMISS" && f.status === "OPEN"))) throw conflict("INVALID_TRANSITION", "Trạng thái hiện tại không cho phép thao tác này.");
      const reopen = input.action === "REOPEN";
      await tx
        .update(qualityFindings)
        .set({ status: reopen ? "OPEN" : input.action === "CLOSE" ? "CLOSED" : "DISMISSED", closingNote: input.note, closedBy: reopen ? null : ctx.user.id, closedAt: reopen ? null : new Date() })
        .where(eq(qualityFindings.id, id));
      await tellResponsible(tx, f.responsibleId, reopen ? "Cần khắc phục lại" : "Nội dung khắc phục đã được xử lý", input.note);
    }
    await audit(tx, ctx, { entity: "finding", entityId: id, departmentId: f.departmentId, action: input.action, old: { status: f.status }, reason: input.note });
  });
}
