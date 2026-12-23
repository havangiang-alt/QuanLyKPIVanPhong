/** Tiến độ, minh chứng, nộp kết quả, nghiệm thu, hủy, mở lại, đổi hạn. */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  employees,
  evidenceFiles,
  kpiExceptions,
  kpiPolicies,
  type ProgressKind,
  qualityFindings,
  taskAssignments,
  taskProgress,
  taskReviews,
  taskDecisions,
  taskScoreLedger,
  taskSubmissions,
  users,
  workPackages,
} from "@/db/schema";
import { CANCEL_KINDS, type TaskStatus, TASK_STATUSES } from "@/domain/constants";
import { assertCriteria, awardedPoints, Decimal } from "@/domain/kpi";
import { addDays, fromVn, performanceMonthOf, vnDate } from "@/domain/time";
import { aggregateStatus, allowedTransitions, CANCELLABLE, findTransition } from "@/domain/transitions";
import { AUTO_DAILY_LABEL, autoReviewText } from "@/lib/labels";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { zDate, zDateTime, zDecimal, zOptText, zText } from "../api";
import { audit, notifyEmployees, notifyManagers, notifyRole } from "../audit";
import { approvalReason, assertApprover, assertNotSelf, canReadDept, isApprover, managesDept, readableDeptIds } from "../authz";
import { loadFile, saveFile } from "../files";
import { type Ctx, sha256 } from "../session";
import { assertPeriodsWritable, getSettings } from "./period";
import { taskRows } from "./tasks";

type Pkg = typeof workPackages.$inferSelect;
type Asg = typeof taskAssignments.$inferSelect;

async function loadAssignment(conn: Conn, id: string): Promise<{ a: Asg; p: Pkg; employeeName: string }> {
  const [r] = await conn
    .select({ a: taskAssignments, p: workPackages, employeeName: employees.fullName })
    .from(taskAssignments)
    .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
    .innerJoin(employees, eq(employees.id, taskAssignments.employeeId))
    .where(and(eq(taskAssignments.id, id), eq(workPackages.publishState, "PUBLISHED")));
  if (!r) throw notFound("Công việc");
  return r;
}

/** Khóa kỳ trước, khóa dòng sau, rồi đọc lại: tránh hai người thao tác cùng lúc. */
async function assignmentForUpdate(tx: Conn, id: string, check: (r: { a: Asg; p: Pkg }) => void, allowSubmitted: boolean) {
  const first = await loadAssignment(tx, id);
  check(first);
  await assertPeriodsWritable(tx, first.p.departmentId, [first.a.employeeId], first.p.performanceMonth, allowSubmitted);
  await tx.execute(sql`SELECT id FROM work_packages WHERE id = ${first.p.id} FOR UPDATE`);
  return loadAssignment(tx, id);
}

const ownerOnly = (ctx: Ctx) => (r: { a: Asg }) => {
  if (!ctx.user.employeeId || r.a.employeeId !== ctx.user.employeeId) throw notFound("Công việc");
};
/** Người ngoài phạm vi nhận 404 để không lộ sự tồn tại; chủ việc không có quyền quản lý nhận 403. */
const managerOnly = (ctx: Ctx) => (r: { a?: Asg; p: Pkg }) => {
  if (canReadDept(ctx.user, r.p.departmentId)) return;
  if (r.a && r.a.employeeId === ctx.user.employeeId) throw forbidden();
  throw notFound("Công việc");
};

export async function refreshPackage(tx: Conn, packageId: string) {
  const rows = await tx.select({ s: taskAssignments.progressStatus }).from(taskAssignments).where(eq(taskAssignments.workPackageId, packageId));
  await tx
    .update(workPackages)
    .set({ status: aggregateStatus(rows.map((r) => r.s)), rowVersion: sql`${workPackages.rowVersion} + 1`, updatedAt: new Date() })
    .where(eq(workPackages.id, packageId));
}

/** ctx null = tác vụ tự động của hệ thống */
export async function log(tx: Conn, ctx: Ctx | null, e: { packageId: string; assignmentId?: string | null; kind: ProgressKind; from?: TaskStatus; to?: TaskStatus; percent?: number; note?: string | null; meta?: Record<string, unknown> }) {
  await tx.insert(taskProgress).values({
    workPackageId: e.packageId,
    assignmentId: e.assignmentId ?? null,
    actorId: ctx?.user.id ?? null,
    kind: e.kind,
    oldStatus: e.from,
    newStatus: e.to,
    percent: e.percent,
    note: e.note,
    meta: e.meta,
  });
}

/** Ghi chênh lệch điểm; tổng sổ của một lượt việc luôn bằng điểm đang hiệu lực. Mỗi nguồn chỉ ghi được một lần. */
export async function postLedger(tx: Conn, r: { a: Asg; p: Pkg }, entryKind: "ACCEPT" | "CORRECT" | "REVERSE", reviewId: string, delta: string) {
  await tx.insert(taskScoreLedger).values({ assignmentId: r.a.id, employeeId: r.a.employeeId, performanceMonth: r.p.performanceMonth, entryKind, reviewId, delta });
}

export const setAssignment = (tx: Conn, id: string, set: Partial<typeof taskAssignments.$inferInsert>) =>
  tx.update(taskAssignments).set({ ...set, updatedAt: new Date() }).where(eq(taskAssignments.id, id));

/* ---------- Chi tiết ---------- */
export async function getTaskDetail(ctx: Ctx, packageId: string) {
  const db = getDb();
  const [p] = await db.select().from(workPackages).where(eq(workPackages.id, packageId));
  if (!p) throw notFound("Công việc");
  const manager = canReadDept(ctx.user, p.departmentId);
  const me = ctx.user.employeeId;
  if (!manager) {
    const mine = me ? await db.$count(taskAssignments, and(eq(taskAssignments.workPackageId, packageId), eq(taskAssignments.employeeId, me))) : 0;
    if (!mine || p.publishState !== "PUBLISHED") throw notFound("Công việc");
  }
  const [row] = await taskRows(db, [eq(workPackages.id, packageId)], { onlyEmployeeId: manager ? undefined : me! });
  const ids = row!.assignments.map((a) => a.id);
  const [memberCount, timeline, files, submissions, reviews, policy, decisions, findings] = await Promise.all([
    db.$count(taskAssignments, eq(taskAssignments.workPackageId, packageId)),
    db
      .select({ e: taskProgress, actor: users.displayName })
      .from(taskProgress)
      .leftJoin(users, eq(users.id, taskProgress.actorId))
      .where(and(eq(taskProgress.workPackageId, packageId), manager ? undefined : or(isNull(taskProgress.assignmentId), inArray(taskProgress.assignmentId, ids))))
      .orderBy(asc(taskProgress.createdAt)),
    db
      .select({ id: evidenceFiles.id, assignmentId: evidenceFiles.assignmentId, name: evidenceFiles.originalName, mediaType: evidenceFiles.mediaType, byteSize: evidenceFiles.byteSize, createdAt: evidenceFiles.createdAt, uploadedBy: users.displayName })
      .from(evidenceFiles)
      .innerJoin(users, eq(users.id, evidenceFiles.uploadedBy))
      .where(and(inArray(evidenceFiles.assignmentId, ids), eq(evidenceFiles.status, "READY")))
      .orderBy(asc(evidenceFiles.createdAt)),
    db.select().from(taskSubmissions).where(inArray(taskSubmissions.assignmentId, ids)).orderBy(desc(taskSubmissions.versionNo)),
    db.select({ r: taskReviews, reviewer: users.displayName }).from(taskReviews).leftJoin(users, eq(users.id, taskReviews.reviewedBy)).where(inArray(taskReviews.assignmentId, ids)).orderBy(desc(taskReviews.reviewVersion)),
    p.policyId ? db.select({ rates: kpiPolicies.acceptanceRates }).from(kpiPolicies).where(eq(kpiPolicies.id, p.policyId)) : [],
    db.select({ d: taskDecisions, by: users.displayName }).from(taskDecisions).innerJoin(users, eq(users.id, taskDecisions.decidedBy)).where(eq(taskDecisions.workPackageId, packageId)).orderBy(desc(taskDecisions.createdAt)),
    db.select({ id: qualityFindings.id, description: qualityFindings.description, severity: qualityFindings.severity, status: qualityFindings.status }).from(qualityFindings).where(eq(qualityFindings.workPackageId, packageId)),
  ]);
  return {
    ...row!,
    expectedOutput: p.expectedOutput,
    checklist: p.acceptanceChecklist,
    managerNotes: p.managerNotes,
    scaleReason: p.scaleReason,
    duplicateReason: p.duplicateReason,
    basePoints: p.basePointsSnapshot,
    pointFactor: p.pointFactorSnapshot,
    cancellationKind: p.cancellationKind,
    cancellationReason: p.cancellationReason,
    jobVersionId: p.jobVersionId,
    memberCount,
    canManage: managesDept(ctx.user, p.departmentId) || isApprover(ctx.user),
    canApprove: isApprover(ctx.user),
    myEmployeeId: me,
    acceptanceRates: policy[0]?.rates ?? [],
    timeline: timeline.map((t) => ({ ...t.e, actor: t.actor ?? "Hệ thống" })),
    files,
    submissions,
    reviews: reviews.map((r) => ({ ...r.r, reviewer: r.reviewer ?? autoReviewText(r.r.mode) })),
    decisions: decisions.map((d) => ({ ...d.d, decidedByName: d.by })),
    findings: manager ? findings : [],
    transitions: Object.fromEntries(
      row!.assignments.map((a) => [a.id, { employee: a.employeeId === me ? allowedTransitions(a.status, "EMPLOYEE") : [], manager: manager ? allowedTransitions(a.status, "MANAGER") : [] }]),
    ),
  };
}

/* ---------- Nhân viên ---------- */
export async function acknowledge(ctx: Ctx, assignmentId: string) {
  return getDb().transaction(async (tx) => {
    const r = await loadAssignment(tx, assignmentId);
    ownerOnly(ctx)(r);
    if (r.a.acknowledgedAt) return;
    await setAssignment(tx, assignmentId, { acknowledgedAt: new Date() });
    await log(tx, ctx, { packageId: r.p.id, assignmentId, kind: "COMMENT", note: "Đã nhận việc" });
  });
}

export const zProgress = z
  .object({
    status: z.enum(TASK_STATUSES).optional(),
    percent: z.coerce.number().int().min(0).max(100).optional(),
    note: zOptText(2000),
    pauseReviewDate: zDate.optional(),
  })
  .refine((v) => v.status || v.percent !== undefined || v.note, "Nhập trạng thái, tiến độ hoặc ghi chú");

async function applyProgress(tx: Conn, ctx: Ctx, r: { a: Asg; p: Pkg }, input: z.output<typeof zProgress>, actor: "EMPLOYEE" | "MANAGER") {
  const { a, p } = r;
  if (input.status && input.status !== a.progressStatus) {
    const rule = findTransition(a.progressStatus, input.status, actor);
    if (!rule) throw conflict("INVALID_TRANSITION", "Không được chuyển trạng thái này theo quy trình.");
    if (rule.noteRequired && (input.note?.length ?? 0) < 5) throw invalid("REASON_REQUIRED", "Chuyển sang trạng thái này phải ghi rõ lý do (tối thiểu 5 ký tự).");
    if (input.status === "TAM_DUNG" && !input.pauseReviewDate) throw invalid("REVIEW_DATE_REQUIRED", "Tạm dừng phải có mốc rà soát.");
    await setAssignment(tx, a.id, {
      progressStatus: input.status,
      progressPercent: input.percent ?? a.progressPercent,
      acknowledgedAt: a.acknowledgedAt ?? (actor === "EMPLOYEE" ? new Date() : null),
      pauseReviewDate: input.status === "TAM_DUNG" ? input.pauseReviewDate : null,
    });
    await log(tx, ctx, { packageId: p.id, assignmentId: a.id, kind: "STATUS", from: a.progressStatus, to: input.status, percent: input.percent, note: input.note });
    await refreshPackage(tx, p.id);
    return;
  }
  if (input.percent !== undefined) {
    if (a.progressStatus !== "DANG_THUC_HIEN") throw conflict("INVALID_TRANSITION", "Chỉ cập nhật tiến độ khi việc đang thực hiện.");
    await setAssignment(tx, a.id, { progressPercent: input.percent });
  }
  await log(tx, ctx, { packageId: p.id, assignmentId: a.id, kind: input.percent !== undefined ? "PROGRESS" : "COMMENT", percent: input.percent, note: input.note });
}

export async function updateMyProgress(ctx: Ctx, assignmentId: string, input: z.output<typeof zProgress>) {
  return getDb().transaction(async (tx) => {
    const r = await assignmentForUpdate(tx, assignmentId, ownerOnly(ctx), true);
    await applyProgress(tx, ctx, r, input, "EMPLOYEE");
    if (input.status === "CHO_XU_LY")
      await notifyManagers(tx, r.p.departmentId, { type: "TASK_BLOCKED", title: `${r.employeeName}: việc chờ xử lý`, body: r.p.title, url: `/tasks/${r.p.id}` });
  });
}

export const zManagerProgress = z.object({ assignmentId: z.guid() }).and(zProgress);
export async function managerProgress(ctx: Ctx, packageId: string, input: z.output<typeof zManagerProgress>) {
  return getDb().transaction(async (tx) => {
    const r = await assignmentForUpdate(tx, input.assignmentId, managerOnly(ctx), false);
    if (r.p.id !== packageId) throw notFound("Công việc");
    await applyProgress(tx, ctx, r, input, "MANAGER");
    await notifyEmployees(tx, [r.a.employeeId], { type: "TASK_UPDATED", title: `Phụ trách cập nhật: ${r.p.title}`, body: input.note ?? undefined, url: `/my/tasks/${r.p.id}` });
  });
}

export const zSubmit = z.object({ completionNote: zText(5, 4000) });
export async function submitAssignment(ctx: Ctx, assignmentId: string, input: z.output<typeof zSubmit>) {
  return getDb().transaction(async (tx) => {
    const { a, p, employeeName } = await assignmentForUpdate(tx, assignmentId, ownerOnly(ctx), true);
    if (a.progressStatus !== "DANG_THUC_HIEN") throw conflict("INVALID_TRANSITION", "Chỉ đề nghị hoàn thành khi việc đang thực hiện.");
    const files = await tx.select({ id: evidenceFiles.id }).from(evidenceFiles).where(and(eq(evidenceFiles.assignmentId, a.id), eq(evidenceFiles.status, "READY")));
    if (p.evidenceRequired && !files.length) throw invalid("EVIDENCE_REQUIRED", "Việc này bắt buộc có minh chứng. Tải tệp trước khi đề nghị hoàn thành.");
    const [last] = await tx.select({ v: taskSubmissions.versionNo }).from(taskSubmissions).where(eq(taskSubmissions.assignmentId, a.id)).orderBy(desc(taskSubmissions.versionNo)).limit(1);
    const [s] = await tx
      .insert(taskSubmissions)
      .values({ assignmentId: a.id, versionNo: (last?.v ?? 0) + 1, completionNote: input.completionNote, evidenceIds: files.map((f) => f.id), submittedBy: ctx.user.id })
      .returning();
    await setAssignment(tx, a.id, { progressStatus: "CHO_NGHIEM_THU", progressPercent: 100, submittedAt: new Date() });
    await log(tx, ctx, { packageId: p.id, assignmentId: a.id, kind: "SUBMIT", from: a.progressStatus, to: "CHO_NGHIEM_THU", note: input.completionNote, meta: { submissionVersion: s!.versionNo, files: files.length } });
    await refreshPackage(tx, p.id);
    await notifyManagers(tx, p.departmentId, { type: "REVIEW_NEEDED", title: `Chờ nghiệm thu: ${p.title}`, body: employeeName, url: `/tasks/${p.id}` });
    return { status: "CHO_NGHIEM_THU", submissionVersion: s!.versionNo };
  });
}

/* ---------- Minh chứng ---------- */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Ảnh (JPG, PNG) nhỏ hơn hẳn tài liệu: mỗi ảnh tối đa 512 KB. */
export const MAX_IMAGE_BYTES = 512 * 1024;
const IMAGE_EXTS = ["jpg", "png"];
const FILE_TYPES: Record<string, { mime: string; check: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", check: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  jpg: { mime: "image/jpeg", check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", check: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", check: (b) => b.subarray(0, 4).toString("latin1") === "PK\x03\x04" && b.includes("word/") },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", check: (b) => b.subarray(0, 4).toString("latin1") === "PK\x03\x04" && b.includes("xl/") },
};
const extOf = (name: string) => {
  const e = name.split(".").pop()?.toLowerCase() ?? "";
  return e === "jpeg" ? "jpg" : e;
};
const storageKey = (key: string) => `evidence/${key}`;

export const zUploadIntent = z.object({ assignmentId: z.guid(), fileName: zText(3, 300), byteSize: z.number().int().positive() });

export async function uploadIntent(ctx: Ctx, input: z.output<typeof zUploadIntent>) {
  const db = getDb();
  const { a, p } = await loadAssignment(db, input.assignmentId);
  ownerOnly(ctx)({ a });
  if (["CHO_NGHIEM_THU", "DA_NGHIEM_THU", "DA_HUY"].includes(a.progressStatus))
    throw conflict("SUBMISSION_LOCKED", "Kết quả đã nộp, không thể thêm minh chứng. Chờ phụ trách trả lại nếu cần bổ sung.");
  const type = FILE_TYPES[extOf(input.fileName)];
  if (!type) throw invalid("FILE_TYPE_NOT_ALLOWED", "Chỉ nhận tệp PDF, JPG, PNG, DOCX, XLSX.");
  if (input.byteSize > MAX_FILE_BYTES) throw invalid("FILE_TOO_LARGE", "Tệp vượt quá 10 MB.");
  const image = IMAGE_EXTS.includes(extOf(input.fileName));
  if (image && input.byteSize > MAX_IMAGE_BYTES) throw invalid("IMAGE_TOO_LARGE", "Ảnh vượt quá 512 KB. Hãy nén hoặc thu nhỏ ảnh trước khi tải lên.");
  const count = await db.$count(evidenceFiles, and(eq(evidenceFiles.assignmentId, a.id), eq(evidenceFiles.status, "READY")));
  if (count >= 20) throw invalid("TOO_MANY_FILES", "Mỗi việc tối đa 20 tệp minh chứng.");
  const [f] = await db
    .insert(evidenceFiles)
    .values({ assignmentId: a.id, objectKey: `${p.performanceMonth}/${randomUUID()}`, originalName: path.basename(input.fileName).replace(/[\u0000-\u001f"\\]/g, "_"), mediaType: type.mime, byteSize: input.byteSize, uploadedBy: ctx.user.id })
    .returning();
  return { id: f!.id, uploadUrl: `/api/v1/evidence/${f!.id}/content`, maxBytes: image ? MAX_IMAGE_BYTES : MAX_FILE_BYTES };
}

async function pendingFile(ctx: Ctx, id: string) {
  const [f] = await getDb().select().from(evidenceFiles).where(eq(evidenceFiles.id, id));
  if (!f || f.uploadedBy !== ctx.user.id || f.status !== "PENDING") throw notFound("Tệp");
  return f;
}

export async function storeUpload(ctx: Ctx, id: string, body: ReadableStream<Uint8Array> | null) {
  const f = await pendingFile(ctx, id);
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (body)
    for await (const c of body as unknown as AsyncIterable<Uint8Array>) {
      size += c.length;
      if (size > MAX_FILE_BYTES || size > f.byteSize) throw invalid("FILE_TOO_LARGE", "Dung lượng tệp không khớp khai báo hoặc vượt 10 MB.");
      chunks.push(c);
    }
  const buf = Buffer.concat(chunks);
  if (buf.length !== f.byteSize) throw invalid("FILE_SIZE_MISMATCH", "Tệp tải lên chưa đầy đủ. Vui lòng thử lại.");
  await saveFile(storageKey(f.objectKey), buf);
}

/** Xác minh lại tệp sau khi tải: loại thực tế phải khớp phần mở rộng. */
export async function completeUpload(ctx: Ctx, id: string) {
  const f = await pendingFile(ctx, id);
  const buf = await loadFile(storageKey(f.objectKey));
  if (!buf || buf.length !== f.byteSize) throw invalid("FILE_SIZE_MISMATCH", "Chưa nhận được nội dung tệp.");
  if (!FILE_TYPES[extOf(f.originalName)]?.check(buf)) throw invalid("FILE_CONTENT_MISMATCH", "Nội dung tệp không đúng định dạng.");
  return getDb().transaction(async (tx) => {
    const { a, p } = await loadAssignment(tx, f.assignmentId);
    if (["CHO_NGHIEM_THU", "DA_NGHIEM_THU", "DA_HUY"].includes(a.progressStatus)) throw conflict("SUBMISSION_LOCKED", "Kết quả đã nộp, không thể thêm minh chứng.");
    await tx.update(evidenceFiles).set({ status: "READY", sha256: sha256(buf) }).where(eq(evidenceFiles.id, id));
    await log(tx, ctx, { packageId: p.id, assignmentId: a.id, kind: "COMMENT", note: `Tải minh chứng: ${f.originalName}`, meta: { evidenceId: id } });
    return { id, name: f.originalName, mediaType: f.mediaType, byteSize: f.byteSize };
  });
}

export async function readEvidence(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select({ f: evidenceFiles, employeeId: taskAssignments.employeeId, departmentId: workPackages.departmentId })
    .from(evidenceFiles)
    .innerJoin(taskAssignments, eq(taskAssignments.id, evidenceFiles.assignmentId))
    .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
    .where(and(eq(evidenceFiles.id, id), eq(evidenceFiles.status, "READY")));
  if (!r) throw notFound("Tệp");
  if (r.employeeId !== ctx.user.employeeId && !canReadDept(ctx.user, r.departmentId))
    throw forbidden("Anh/chị không có quyền xem tệp minh chứng này.", "EVIDENCE_ACCESS_DENIED");
  return { name: r.f.originalName, mediaType: r.f.mediaType, data: (await loadFile(storageKey(r.f.objectKey))) ?? Buffer.alloc(0) };
}

/* ---------- Nghiệm thu ---------- */
export const zReview = z
  .object({ outcome: z.enum(["ACCEPT", "RETURN_FOR_REVISION"]), acceptanceRate: zDecimal.nullish(), comment: zOptText(4000), criteriaPassed: z.array(z.boolean()).max(50).nullish() })
  .refine((v) => v.outcome !== "ACCEPT" || v.acceptanceRate != null, { path: ["acceptanceRate"], message: "Chọn mức nghiệm thu" });

export async function insertReview(
  tx: Conn,
  ctx: Ctx | null,
  r: { a: Asg; p: Pkg },
  v: { outcome: "ACCEPT" | "RETURN_FOR_REVISION"; rate: string | null; comment: string | null; appealId?: string; criteriaResults?: ReturnType<typeof assertCriteria>; autoMode?: "AUTO_DAILY" },
) {
  const [policy] = r.p.policyId ? await tx.select().from(kpiPolicies).where(eq(kpiPolicies.id, r.p.policyId)) : [];
  if (!policy) throw conflict("UNAPPROVED_POLICY", "Công việc chưa gắn chính sách KPI được duyệt.");
  const awarded = v.rate === null ? "0" : awardedPoints(r.a.assignedPointsSnapshot, v.rate, policy).toFixed(6);
  const [last] = await tx.select().from(taskReviews).where(eq(taskReviews.assignmentId, r.a.id)).orderBy(desc(taskReviews.reviewVersion)).limit(1);
  const [sub] = await tx.select({ id: taskSubmissions.id }).from(taskSubmissions).where(eq(taskSubmissions.assignmentId, r.a.id)).orderBy(desc(taskSubmissions.versionNo)).limit(1);
  const [review] = await tx
    .insert(taskReviews)
    .values({
      assignmentId: r.a.id,
      submissionId: sub?.id ?? null,
      reviewVersion: (last?.reviewVersion ?? 0) + 1,
      outcome: v.outcome,
      acceptanceRate: v.rate,
      awardedPointsSnapshot: awarded,
      comment: v.comment,
      mode: ctx ? "MANUAL" : (v.autoMode ?? "AUTO_NO_EXCEPTION"),
      criteriaResults: v.criteriaResults ?? null,
      reviewedBy: ctx?.user.id ?? null,
      supersedesReviewId: r.a.currentReviewId,
      appealId: v.appealId ?? null,
    })
    .returning();
  return review!;
}

const pct = (rate: string) => `${new Decimal(rate).mul(100).toString()}%`;

export async function reviewAssignment(ctx: Ctx, assignmentId: string, input: z.output<typeof zReview>) {
  return getDb().transaction(async (tx) => {
    const r = await assignmentForUpdate(tx, assignmentId, managerOnly(ctx), false);
    assertNotSelf(ctx.user, r.a.employeeId);
    if (r.a.progressStatus !== "CHO_NGHIEM_THU") throw conflict("INVALID_TRANSITION", "Chỉ nghiệm thu việc đang ở trạng thái chờ nghiệm thu.");
    const accept = input.outcome === "ACCEPT";
    const rate = accept ? input.acceptanceRate! : null;
    if ((!accept || new Decimal(rate!).lt(1)) && (input.comment?.length ?? 0) < 5)
      throw invalid("REASON_REQUIRED", "Trả lại hoặc nghiệm thu dưới 100% phải ghi lý do đánh giá (tối thiểu 5 ký tự).");
    const criteriaResults = accept ? assertCriteria(r.p.criteriaSnapshot, input.criteriaPassed, rate!) : null;
    const review = await insertReview(tx, ctx, r, { outcome: input.outcome, rate, comment: input.comment, criteriaResults });
    const to: TaskStatus = accept ? "DA_NGHIEM_THU" : "DANG_THUC_HIEN";
    await setAssignment(tx, r.a.id, { progressStatus: to, currentReviewId: accept ? review.id : null });
    if (accept) await postLedger(tx, r, "ACCEPT", review.id, review.awardedPointsSnapshot);
    await log(tx, ctx, { packageId: r.p.id, assignmentId: r.a.id, kind: "REVIEW", from: r.a.progressStatus, to, note: input.comment, meta: { rate, awardedPoints: review.awardedPointsSnapshot, reviewVersion: review.reviewVersion } });
    await refreshPackage(tx, r.p.id);
    await audit(tx, ctx, { entity: "review", entityId: review.id, departmentId: r.p.departmentId, action: accept ? "ACCEPT" : "RETURN", new: { assignmentId, rate, awardedPoints: review.awardedPointsSnapshot }, reason: input.comment });
    await notifyEmployees(tx, [r.a.employeeId], { type: "REVIEWED", title: accept ? `Đã nghiệm thu ${pct(rate!)}: ${r.p.title}` : `Cần bổ sung: ${r.p.title}`, body: input.comment ?? undefined, url: `/my/tasks/${r.p.id}` });
    return { reviewId: review.id, outcome: review.outcome, acceptanceRate: rate, awardedPoints: review.awardedPointsSnapshot, reviewedAt: review.reviewedAt };
  });
}

/** Lãnh đạo hiệu chỉnh kết quả đã nghiệm thu: tạo bản nghiệm thu mới thay thế, giữ bản cũ. */
export async function correctReviewTx(tx: Conn, ctx: Ctx, assignmentId: string, rate: string, reason: string, appealId?: string) {
  assertApprover(ctx.user);
  const r = await assignmentForUpdate(tx, assignmentId, () => {}, true);
  assertNotSelf(ctx.user, r.a.employeeId);
  if (r.a.progressStatus !== "DA_NGHIEM_THU" || !r.a.currentReviewId) throw conflict("INVALID_TRANSITION", "Công việc chưa có kết quả nghiệm thu để hiệu chỉnh.");
  const [old] = await tx.select().from(taskReviews).where(eq(taskReviews.id, r.a.currentReviewId));
  if (new Decimal(old!.acceptanceRate!).eq(rate)) throw invalid("NO_CHANGE", "Mức nghiệm thu mới trùng mức hiện tại.");
  const review = await insertReview(tx, ctx, r, { outcome: "ACCEPT", rate, comment: reason, appealId });
  await setAssignment(tx, assignmentId, { currentReviewId: review.id });
  await postLedger(tx, r, "CORRECT", review.id, new Decimal(review.awardedPointsSnapshot).minus(old!.awardedPointsSnapshot).toFixed(6));
  await log(tx, ctx, { packageId: r.p.id, assignmentId, kind: "REVIEW", note: `Lãnh đạo hiệu chỉnh ${pct(old!.acceptanceRate!)} → ${pct(rate)}: ${reason}`, meta: { rate, awardedPoints: review.awardedPointsSnapshot, reviewVersion: review.reviewVersion } });
  await audit(tx, ctx, { entity: "review", entityId: review.id, departmentId: r.p.departmentId, action: "CORRECT", old: { rate: old!.acceptanceRate, awardedPoints: old!.awardedPointsSnapshot }, new: { assignmentId, rate, awardedPoints: review.awardedPointsSnapshot }, reason });
  return review;
}

/* ---------- Kiểm tra ngẫu nhiên việc tự hoàn thành cuối ngày ---------- */
export const zSpotCheck = z.object({ acceptanceRate: zDecimal, comment: zOptText(4000) });

/**
 * Trưởng phòng/phụ trách nhóm kiểm tra tại hiện trường việc hệ thống đã tự hoàn thành 100%:
 * giữ 100% (xác nhận đạt) hoặc hạ mức. Tạo bản nghiệm thu mới thay thế, giữ bản tự động; điểm chênh lệch ghi vào sổ.
 */
export async function spotCheckAssignment(ctx: Ctx, assignmentId: string, input: z.output<typeof zSpotCheck>) {
  return getDb().transaction(async (tx) => {
    const r = await assignmentForUpdate(tx, assignmentId, managerOnly(ctx), false);
    assertNotSelf(ctx.user, r.a.employeeId);
    const [old] = r.a.currentReviewId ? await tx.select().from(taskReviews).where(eq(taskReviews.id, r.a.currentReviewId)) : [];
    if (r.a.progressStatus !== "DA_NGHIEM_THU" || old?.mode !== "AUTO_DAILY")
      throw conflict("INVALID_TRANSITION", "Chỉ kiểm tra việc hệ thống tự hoàn thành cuối ngày và chưa được kiểm tra.");
    const rate = input.acceptanceRate;
    const comment = input.comment?.trim() || null;
    if (new Decimal(rate).lt(1) && (comment?.length ?? 0) < 5)
      throw invalid("REASON_REQUIRED", "Hạ mức hoàn thành phải ghi kết quả kiểm tra thực tế (tối thiểu 5 ký tự).");
    const review = await insertReview(tx, ctx, r, { outcome: "ACCEPT", rate, comment: comment ?? "Kiểm tra thực tế: đạt yêu cầu" });
    await setAssignment(tx, assignmentId, { currentReviewId: review.id });
    const delta = new Decimal(review.awardedPointsSnapshot).minus(old.awardedPointsSnapshot);
    if (!delta.isZero()) await postLedger(tx, r, "CORRECT", review.id, delta.toFixed(6));
    const changed = !new Decimal(old.acceptanceRate!).eq(rate);
    const note = changed ? `Kiểm tra ngẫu nhiên: ${pct(old.acceptanceRate!)} → ${pct(rate)}${comment ? `: ${comment}` : ""}` : `Kiểm tra ngẫu nhiên: xác nhận đạt ${pct(rate)}${comment ? `: ${comment}` : ""}`;
    await log(tx, ctx, { packageId: r.p.id, assignmentId, kind: "REVIEW", note, meta: { rate, awardedPoints: review.awardedPointsSnapshot, reviewVersion: review.reviewVersion, spotCheck: true } });
    await audit(tx, ctx, { entity: "review", entityId: review.id, departmentId: r.p.departmentId, action: "SPOT_CHECK", old: { rate: old.acceptanceRate, awardedPoints: old.awardedPointsSnapshot }, new: { assignmentId, rate, awardedPoints: review.awardedPointsSnapshot }, reason: comment });
    if (changed) await notifyEmployees(tx, [r.a.employeeId], { type: "REVIEWED", title: `Kiểm tra thực tế, cập nhật ${pct(rate)}: ${r.p.title}`, body: comment ?? undefined, url: `/my/tasks/${r.p.id}` });
    return { reviewId: review.id, acceptanceRate: rate, awardedPoints: review.awardedPointsSnapshot };
  });
}

export const zSpotCheckQuery = z.object({ departmentId: z.guid().optional(), from: zDate.optional(), to: zDate.optional(), checked: z.enum(["1"]).optional() });

/** Việc tự hoàn thành cuối ngày: chưa kiểm tra (mặc định) hoặc đã kiểm tra. */
export async function spotCheckList(ctx: Ctx, q: z.output<typeof zSpotCheckQuery>) {
  const scope = readableDeptIds(ctx.user);
  if (scope && !scope.length) throw forbidden();
  if (q.departmentId && !canReadDept(ctx.user, q.departmentId)) throw forbidden();
  const depts = q.departmentId ? [q.departmentId] : scope;
  const current = q.checked
    ? sql`EXISTS (SELECT 1 FROM task_assignments ta JOIN task_reviews cr ON cr.id = ta.current_review_id JOIN task_reviews pr ON pr.id = cr.supersedes_review_id WHERE ta.work_package_id = ${workPackages.id} AND cr.mode = 'MANUAL' AND pr.mode = 'AUTO_DAILY')`
    : sql`EXISTS (SELECT 1 FROM task_assignments ta JOIN task_reviews cr ON cr.id = ta.current_review_id WHERE ta.work_package_id = ${workPackages.id} AND cr.mode = 'AUTO_DAILY')`;
  const rows = await taskRows(getDb(), [
    depts ? inArray(workPackages.departmentId, depts) : undefined,
    q.from ? sql`${workPackages.dueAt} >= ${fromVn(q.from)}` : undefined,
    q.to ? sql`${workPackages.dueAt} < ${fromVn(addDays(q.to, 1))}` : undefined,
    current,
  ]);
  const db = getDb();
  const ids = rows.flatMap((p) => p.assignments.map((a) => a.id));
  // Bản nghiệm thu đang hiệu lực và bản ngay trước nó: biết việc nào là tự hoàn thành, ai đã kiểm tra
  const reviews = ids.length
    ? await db
        .select({ assignmentId: taskAssignments.id, mode: taskReviews.mode, prevMode: sql<string | null>`(SELECT pr.mode FROM task_reviews pr WHERE pr.id = ${taskReviews.supersedesReviewId})`, comment: taskReviews.comment, reviewedAt: taskReviews.reviewedAt, reviewer: users.displayName })
        .from(taskAssignments)
        .innerJoin(taskReviews, eq(taskReviews.id, taskAssignments.currentReviewId))
        .leftJoin(users, eq(users.id, taskReviews.reviewedBy))
        .where(inArray(taskAssignments.id, ids))
    : [];
  const byId = new Map(reviews.map((r) => [r.assignmentId, r]));
  const items = rows
    .flatMap((p) =>
      p.assignments
        .filter((a) => {
          const r = byId.get(a.id);
          return q.checked ? r?.mode === "MANUAL" && r.prevMode === "AUTO_DAILY" : r?.mode === "AUTO_DAILY";
        })
        .map((a) => ({ ...p, assignments: undefined, assignment: a, check: byId.get(a.id)! })),
    )
    .sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime());
  return { items, total: items.length, label: AUTO_DAILY_LABEL };
}

export async function reviewQueue(ctx: Ctx, departmentId?: string) {
  const scope = readableDeptIds(ctx.user);
  if (scope && !scope.length) throw forbidden();
  if (departmentId && !canReadDept(ctx.user, departmentId)) throw forbidden();
  const depts = departmentId ? [departmentId] : scope;
  const rows = await taskRows(getDb(), [
    depts ? inArray(workPackages.departmentId, depts) : undefined,
    sql`EXISTS (SELECT 1 FROM task_assignments ta WHERE ta.work_package_id = ${workPackages.id} AND ta.progress_status = 'CHO_NGHIEM_THU')`,
  ]);
  const items = rows
    .flatMap((p) => p.assignments.filter((a) => a.status === "CHO_NGHIEM_THU").map((a) => ({ ...p, assignments: undefined, assignment: a, submittedLate: !!a.submittedAt && a.submittedAt > p.dueAt })))
    .sort((a, b) => a.assignment.submittedAt!.getTime() - b.assignment.submittedAt!.getTime());
  return { items, total: items.length };
}

/* ---------- Hủy, mở lại, đổi hạn ---------- */
export async function packageForUpdate(tx: Conn, ctx: Ctx, id: string, allowSubmitted: boolean) {
  const [p] = await tx.select().from(workPackages).where(eq(workPackages.id, id));
  if (!p || p.publishState !== "PUBLISHED") throw notFound("Công việc");
  managerOnly(ctx)({ p });
  const people = await tx.select({ e: taskAssignments.employeeId }).from(taskAssignments).where(eq(taskAssignments.workPackageId, id));
  await assertPeriodsWritable(tx, p.departmentId, people.map((x) => x.e), p.performanceMonth, allowSubmitted);
  const [fresh] = await tx.select().from(workPackages).where(eq(workPackages.id, id)).for("update");
  const as = await tx.select().from(taskAssignments).where(eq(taskAssignments.workPackageId, id));
  return { p: fresh!, as };
}

export const zCancel = z.object({ kind: z.enum(CANCEL_KINDS), reason: zText(5, 2000) });

/**
 * Hủy mềm. Nguyên nhân khách quan/giao nhầm tạo ngoại lệ chờ lãnh đạo xác nhận;
 * lỗi không hoàn thành vẫn giữ điểm giao G và ghi 0 điểm đạt (không ngụy trang thành khách quan).
 */
export async function cancelTask(ctx: Ctx, id: string, input: z.output<typeof zCancel>) {
  return getDb().transaction(async (tx) => {
    const { p, as } = await packageForUpdate(tx, ctx, id, false);
    if (as.some((a) => !CANCELLABLE.includes(a.progressStatus))) throw conflict("INVALID_TRANSITION", "Không thể hủy việc đã nộp, đã nghiệm thu hoặc đã hủy.");
    await tx.update(workPackages).set({ status: "DA_HUY", cancellationKind: input.kind, cancellationReason: input.reason, cancelledBy: ctx.user.id, rowVersion: p.rowVersion + 1, updatedAt: new Date() }).where(eq(workPackages.id, id));
    for (const a of as) {
      await setAssignment(tx, a.id, { progressStatus: "DA_HUY" });
      await log(tx, ctx, { packageId: id, assignmentId: a.id, kind: "STATUS", from: a.progressStatus, to: "DA_HUY", note: input.reason, meta: { kind: input.kind } });
      if (input.kind !== "EMPLOYEE_FAULT")
        await tx.insert(kpiExceptions).values({ employeeId: a.employeeId, performanceMonth: p.performanceMonth, workPackageId: id, exceptionType: "TASK_CANCELLED", reason: input.reason, requestedBy: ctx.user.id });
    }
    await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "CANCEL", old: { status: p.status }, new: { kind: input.kind }, reason: input.reason });
    await notifyEmployees(tx, as.map((a) => a.employeeId), { type: "TASK_CANCELLED", title: `Việc đã hủy: ${p.title}`, body: input.reason, url: `/my/tasks/${id}` });
    if (input.kind !== "EMPLOYEE_FAULT") await notifyRole(tx, "COMPANY_LEADER", { type: "EXCEPTION_OPEN", title: `Xác nhận hủy việc: ${p.title}`, url: "/exceptions" });
  });
}

export const zReopen = z.object({ assignmentId: z.guid().optional(), reason: zText(5, 2000) });

export async function reopenTx(tx: Conn, ctx: Ctx, id: string, assignmentId: string | undefined, reason: string) {
  const { p, as } = await packageForUpdate(tx, ctx, id, true);
  // Gói đã hủy phải mở lại trọn gói để giữ tổng tỷ phần 100%
  const list = as.filter((a) => (p.status === "DA_HUY" ? a.progressStatus === "DA_HUY" : a.progressStatus === "DA_NGHIEM_THU" && a.id === assignmentId));
  if (!list.length) throw conflict("INVALID_TRANSITION", "Chọn lượt việc đã nghiệm thu hoặc đã hủy để mở lại.");
  for (const a of list) {
    if (a.currentReviewId) {
      const [cur] = await tx.select({ x: taskReviews.awardedPointsSnapshot }).from(taskReviews).where(eq(taskReviews.id, a.currentReviewId));
      await postLedger(tx, { a, p }, "REVERSE", a.currentReviewId, new Decimal(cur!.x).neg().toFixed(6));
    }
    await setAssignment(tx, a.id, { progressStatus: "DANG_THUC_HIEN", currentReviewId: null });
    await log(tx, ctx, { packageId: id, assignmentId: a.id, kind: "REOPEN", from: a.progressStatus, to: "DANG_THUC_HIEN", note: reason });
  }
  await tx.update(workPackages).set({ status: "DANG_THUC_HIEN", cancellationKind: null, cancellationReason: null, cancelledBy: null }).where(eq(workPackages.id, id));
  await refreshPackage(tx, id);
  await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "REOPEN", old: { status: p.status, cancellationKind: p.cancellationKind, cancellationReason: p.cancellationReason, reviews: list.map((a) => a.currentReviewId) }, reason });
  await notifyEmployees(tx, list.map((a) => a.employeeId), { type: "TASK_REOPENED", title: `Lãnh đạo mở lại việc: ${p.title}`, body: reason, url: `/my/tasks/${id}` });
}

export async function reopenTask(ctx: Ctx, id: string, input: z.output<typeof zReopen>) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, input.reason)!;
  return getDb().transaction(async (tx) => {
    const n = await tx.$count(kpiExceptions, and(eq(kpiExceptions.workPackageId, id), eq(kpiExceptions.status, "OPEN")));
    if (n) throw conflict("OPEN_EXCEPTION", "Việc đang có ngoại lệ hủy chờ quyết định. Xử lý tại màn hình Ngoại lệ.");
    await reopenTx(tx, ctx, id, input.assignmentId, reason);
  });
}

export const zDeadline = z.object({ dueAt: zDateTime, reason: zText(5, 2000), expectedVersion: z.number().int().optional() });

export const changeDeadline = (ctx: Ctx, id: string, input: z.output<typeof zDeadline>) => getDb().transaction((tx) => changeDeadlineTx(tx, ctx, id, input, { batchId: randomUUID() }));

export type DecisionLink = { batchId: string; urgentTaskId?: string | null; overloadId?: string | null };
export async function changeDeadlineTx(tx: Conn, ctx: Ctx, id: string, input: z.output<typeof zDeadline>, link: DecisionLink) {
  const { p, as } = await packageForUpdate(tx, ctx, id, false);
  if (input.expectedVersion !== undefined && input.expectedVersion !== p.rowVersion) throw conflict("STALE_VERSION", "Dữ liệu đã được người khác cập nhật. Tải lại trang rồi thử lại.");
  if (["DA_NGHIEM_THU", "DA_HUY"].includes(p.status)) throw conflict("INVALID_TRANSITION", "Việc đã kết thúc, không đổi hạn.");
  const dueAt = new Date(input.dueAt);
  if (dueAt < p.startAt) throw invalid("INVALID_DATES", "Hạn mới phải sau thời điểm bắt đầu.");
  const settings = await getSettings(tx);
  const month = performanceMonthOf(p.startAt, dueAt, settings.monthRule);
  if (month !== p.performanceMonth) {
    // Đã có người được nghiệm thu thì không chuyển kỳ ghi điểm của cả gói
    if (as.some((a) => a.progressStatus === "DA_NGHIEM_THU")) throw conflict("PERFORMANCE_MONTH_FIXED", "Một phần việc đã nghiệm thu; không thể đổi hạn sang tháng khác.");
    await assertPeriodsWritable(tx, p.departmentId, as.map((a) => a.employeeId), month);
  }
  await tx.update(workPackages).set({ dueAt, performanceMonth: month, rowVersion: p.rowVersion + 1, updatedAt: new Date() }).where(eq(workPackages.id, id));
  const change = { oldDue: p.dueAt.toISOString(), newDue: dueAt.toISOString(), oldMonth: p.performanceMonth, newMonth: month };
  await log(tx, ctx, { packageId: id, kind: "DEADLINE", note: input.reason, meta: change });
  await tx.insert(taskDecisions).values({ ...link, workPackageId: id, decisionType: "DEADLINE", oldData: { dueAt: p.dueAt.toISOString(), month: p.performanceMonth }, newData: { dueAt: dueAt.toISOString(), month }, reason: input.reason, decidedBy: ctx.user.id });
  await audit(tx, ctx, { entity: "task", entityId: id, departmentId: p.departmentId, action: "CHANGE_DEADLINE", old: { dueAt: p.dueAt, month: p.performanceMonth }, new: { dueAt, month }, reason: input.reason });
  await notifyEmployees(tx, as.map((a) => a.employeeId), { type: "DEADLINE_CHANGED", title: `Đổi hạn: ${p.title}`, body: `Hạn mới ${vnDate(dueAt).split("-").reverse().join("/")}. ${input.reason}`, url: `/my/tasks/${id}` });
  return { performanceMonth: month };
}

