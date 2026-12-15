import { and, desc, eq, inArray, isNull, lte, max, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { departments, importBatches, jobs, jobVersions, taskAssignments, users, workPackages } from "@/db/schema";
import type { CalcMode } from "@/domain/constants";
import { basePoints } from "@/domain/kpi";
import { vnMonth } from "@/domain/time";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { readXlsx } from "@/lib/xlsx-read";
import { zMonth, zOptText, zText } from "../api";
import { audit, notifyRole } from "../audit";
import { approvalReason, assertApprover, hasRole, managesDept } from "../authz";
import { type Ctx, sha256 } from "../session";
import { assertPeriodWritable } from "./period";
import { policyForDisplay } from "./policy";

const zContent = z.object({
  name: zText(3, 300),
  componentDescription: zText(3, 6000),
  unit: zText(1, 150),
  nature: zOptText(150),
  complexity: z.coerce.number().int().min(1, "Độ phức tạp từ 1 đến 5").max(5, "Độ phức tạp từ 1 đến 5"),
  acceptanceCriteria: zText(3, 6000),
  evidenceGuide: zOptText(6000),
  exclusions: zOptText(6000),
  eligiblePositions: zOptText(300),
});
const zGuide = (keys: string[]) =>
  z
    .record(z.string(), z.string().trim().max(1000))
    .nullish()
    .transform((v) => {
      const kept = Object.fromEntries(Object.entries(v ?? {}).filter(([k, x]) => keys.includes(k) && x));
      return Object.keys(kept).length ? kept : null;
    });
/** Phần bổ sung của danh mục 7 nhóm: ngưỡng hệ số, tiêu chí trọng yếu, hướng dẫn mức nghiệm thu. */
const zRules = z.object({
  scaleUnit: zOptText(200),
  scaleRules: zGuide(["1", "1.5", "2"]),
  criteria: z.array(z.object({ text: zText(3, 500), critical: z.boolean().default(false) })).max(20).default([]),
  gradeGuide: zGuide(["100", "70", "50", "0"]),
  autoAccept: z.boolean().default(false),
});
const zFull = zContent.extend(zRules.shape);
type Content = z.output<typeof zFull>;
const BASE_KEYS = Object.keys(zContent.shape) as (keyof z.output<typeof zContent>)[];
const CONTENT_KEYS = Object.keys(zFull.shape) as (keyof Content)[];
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const canonical = (v: unknown): string =>
  v && typeof v === "object" && !Array.isArray(v)
    ? JSON.stringify(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]))
    : Array.isArray(v)
      ? `[${v.map(canonical).join(",")}]`
      : JSON.stringify(v ?? null);

// zOptText đổi undefined thành null; với bản vá phải phân biệt "không gửi" và "xóa trống".
const zContentPatch = z
  .record(z.string(), z.unknown())
  .transform((raw, c) => {
    const r = zFull.partial().safeParse(raw);
    if (!r.success) {
      for (const i of r.error.issues) c.addIssue({ code: "custom", message: i.message, path: i.path });
      return z.NEVER;
    }
    return Object.fromEntries(CONTENT_KEYS.filter((k) => raw[k] !== undefined).map((k) => [k, r.data[k]])) as Partial<Content>;
  });

export const zJobCreate = zFull.extend({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}\.[0-9]{2}(\.[0-9]{2})?$/, "Mã dạng ABC.01"),
  departmentId: z.guid(),
  category: zText(2, 120),
});
export const zJobPatch = z.object({ changes: zContentPatch.default({}), changeReason: zText(5, 1000) });
export const zJobSubmit = z.object({ note: zOptText(1000), changes: zContentPatch.optional() });
export const zJobApprove = z.object({ effectiveMonth: zMonth, reason: zOptText(1000) });
export const zJobApproveBulk = zJobApprove.extend({ codes: z.array(z.string()).min(1).max(200) });
export const zReason = z.object({ reason: zText(5, 1000) });
export const zCatalogQuery = z.object({
  departmentCode: z.string().optional(),
  status: z.enum(["APPROVED", "PENDING", "ARCHIVED"]).optional(),
  q: z.string().max(100).optional(),
  month: zMonth.optional(),
});

/**
 * Phiên bản đã duyệt có hiệu lực trong tháng; không có = mã chưa được dùng chấm chính thức.
 * Kỳ theo quy tắc 7 nhóm chỉ nhận phiên bản được lãnh đạo duyệt trong phần mềm, không nhận trạng thái kế thừa từ tệp nguồn.
 */
export async function effectiveVersion(conn: Conn, jobId: string, month: string, mode: CalcMode) {
  const [v] = await conn
    .select()
    .from(jobVersions)
    .where(
      and(
        eq(jobVersions.jobId, jobId),
        eq(jobVersions.approvalState, "APPROVED"),
        mode === "KPI7" ? eq(jobVersions.ruleset, "KPI7") : undefined,
        or(isNull(jobVersions.effectiveFromMonth), lte(jobVersions.effectiveFromMonth, month)),
      ),
    )
    .orderBy(desc(sql`coalesce(${jobVersions.effectiveFromMonth}, '')`), desc(jobVersions.versionNo))
    .limit(1);
  return v ?? null;
}

/** Xem đủ danh mục: lãnh đạo, trưởng phòng/phụ trách, quản trị (nhập liệu dự thảo). */
const isStaff = (u: Ctx["user"]) => hasRole(u, "COMPANY_LEADER", "DEPARTMENT_MANAGER", "SYSTEM_ADMIN");

export async function listCatalog(ctx: Ctx, q: z.output<typeof zCatalogQuery>) {
  const db = getDb();
  const u = ctx.user;
  const month = q.month ?? vnMonth();
  // Nhân viên chỉ xem mã đang gắn với việc của mình; phụ trách/lãnh đạo/quản trị xem đủ danh mục chung
  let only: string[] | null = null;
  // Nhân viên nhóm tự đề xuất kế hoạch được xem thêm mã đang hiệu lực của nhóm mình để lập đề xuất
  if (!isStaff(u)) {
    const rows = u.employeeId
      ? await db
          .selectDistinct({ id: workPackages.jobId })
          .from(taskAssignments)
          .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
          .where(and(eq(taskAssignments.employeeId, u.employeeId), eq(workPackages.publishState, "PUBLISHED")))
      : [];
    const own = u.employeeDepartmentId
      ? await db
          .select({ id: jobs.id })
          .from(jobs)
          .innerJoin(departments, and(eq(departments.id, jobs.departmentId), eq(departments.planningMode, "PROPOSAL")))
          .where(and(eq(jobs.departmentId, u.employeeDepartmentId), eq(jobs.isArchived, false), sql`EXISTS (SELECT 1 FROM job_versions v WHERE v.job_id = ${jobs.id} AND v.approval_state = 'APPROVED')`))
      : [];
    only = [...new Set([...rows, ...own].map((r) => r.id))];
    if (!only.length) return { items: [], total: 0, month, pointFactor: null, calcMode: null };
  }
  const [list, policy] = await Promise.all([
    db
      .select({ job: jobs, dept: departments })
      .from(jobs)
      .innerJoin(departments, eq(departments.id, jobs.departmentId))
      .where(and(q.departmentCode ? eq(departments.code, q.departmentCode) : undefined, only ? inArray(jobs.id, only) : undefined))
      .orderBy(departments.sortOrder, jobs.sourceOrder, jobs.code),
    policyForDisplay(db, month),
  ]);
  const versions = list.length
    ? await db.select().from(jobVersions).where(inArray(jobVersions.jobId, list.map((x) => x.job.id))).orderBy(desc(jobVersions.versionNo))
    : [];
  const needle = q.q?.toLowerCase();
  const items = list
    .map(({ job, dept }) => {
      const vs = versions.filter((v) => v.jobId === job.id);
      const effective = vs
        .filter((v) => v.approvalState === "APPROVED" && (policy.calcMode !== "KPI7" || v.ruleset === "KPI7") && (!v.effectiveFromMonth || v.effectiveFromMonth <= month))
        .sort((a, b) => (b.effectiveFromMonth ?? "").localeCompare(a.effectiveFromMonth ?? "") || b.versionNo - a.versionNo)[0];
      const pending = vs.find((v) => v.approvalState === "DRAFT" || v.approvalState === "PROPOSED");
      const shown = effective ?? pending ?? vs[0]!;
      return {
        id: job.id,
        code: job.code,
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        category: job.category,
        isArchived: job.isArchived,
        officialEnabled: !!effective && !job.isArchived,
        versionId: shown.id,
        versionNo: shown.versionNo,
        name: shown.name,
        componentDescription: shown.componentDescription,
        unit: shown.unit,
        nature: shown.nature,
        complexity: shown.complexity,
        basePoints: basePoints(shown.complexity, policy.pointFactor).toString(),
        acceptanceCriteria: shown.acceptanceCriteria,
        evidenceGuide: shown.evidenceGuide,
        exclusions: shown.exclusions,
        eligiblePositions: shown.eligiblePositions,
        ruleset: shown.ruleset,
        scaleUnit: shown.scaleUnit,
        scaleRules: shown.scaleRules,
        criteria: shown.criteria,
        gradeGuide: shown.gradeGuide,
        autoAccept: shown.autoAccept,
        reviewNote: shown.reviewNote,
        sourceStatus: shown.sourceStatus,
        approvalState: shown.approvalState,
        effectiveFromMonth: shown.effectiveFromMonth,
        pendingVersion: pending ? { id: pending.id, versionNo: pending.versionNo, state: pending.approvalState } : null,
      };
    })
    .filter((x) => !needle || `${x.code} ${x.name} ${x.category}`.toLowerCase().includes(needle))
    .filter(
      (x) =>
        !q.status ||
        (q.status === "ARCHIVED" ? x.isArchived : q.status === "APPROVED" ? x.officialEnabled : !x.isArchived && !!x.pendingVersion),
    );
  return { items, total: items.length, month, pointFactor: policy.pointFactor, calcMode: policy.calcMode };
}

export async function getJob(ctx: Ctx, code: string) {
  const found = (await listCatalog(ctx, {})).items.find((x) => x.code === code);
  if (!found) throw notFound("Mã công việc");
  const versions = await getDb()
    .select({ v: jobVersions, approver: users.displayName })
    .from(jobVersions)
    .leftJoin(users, eq(users.id, jobVersions.approvedBy))
    .where(eq(jobVersions.jobId, found.id))
    .orderBy(desc(jobVersions.versionNo));
  const staff = isStaff(ctx.user);
  return {
    ...found,
    versions: versions.filter((x) => staff || x.v.approvalState === "APPROVED").map((x) => ({ ...x.v, approver: x.approver })),
  };
}

async function jobForUpdate(tx: Conn, code: string) {
  const [j] = await tx.select().from(jobs).where(eq(jobs.code, code)).for("update");
  if (!j) throw notFound("Mã công việc");
  return j;
}

const latestVersion = async (tx: Conn, jobId: string) =>
  (await tx.select().from(jobVersions).where(eq(jobVersions.jobId, jobId)).orderBy(desc(jobVersions.versionNo)).limit(1))[0]!;

const pendingOf = (jobId: string) => and(eq(jobVersions.jobId, jobId), inArray(jobVersions.approvalState, ["DRAFT", "PROPOSED"]));

/** Trả null nếu nội dung không đổi. Phiên bản cũ luôn giữ nguyên, bản nháp bị thay được lưu trữ. */
async function addVersion(
  tx: Conn,
  ctx: Ctx,
  job: typeof jobs.$inferSelect,
  changes: Partial<Content>,
  state: "DRAFT" | "PROPOSED",
  changeReason: string,
) {
  const latest = await latestVersion(tx, job.id);
  const changed = CONTENT_KEYS.filter((k) => changes[k] !== undefined && !same(changes[k], latest[k]));
  // Phiên bản theo quy chế cũ được phép lập lại nguyên nội dung để trình duyệt theo quy tắc 7 nhóm
  const renew = latest.ruleset === "LEGACY" && latest.approvalState === "APPROVED";
  if (!changed.length && !renew) return null;
  await tx.update(jobVersions).set({ approvalState: "ARCHIVED" }).where(pendingOf(job.id));
  const [v] = await tx
    .insert(jobVersions)
    .values({
      jobId: job.id,
      versionNo: latest.versionNo + 1,
      name: latest.name,
      componentDescription: latest.componentDescription,
      unit: latest.unit,
      nature: latest.nature,
      complexity: latest.complexity,
      acceptanceCriteria: latest.acceptanceCriteria,
      evidenceGuide: latest.evidenceGuide,
      exclusions: latest.exclusions,
      eligiblePositions: latest.eligiblePositions,
      sourceStatus: latest.sourceStatus,
      scopeConfirmed: latest.scopeConfirmed,
      scaleUnit: latest.scaleUnit,
      scaleRules: latest.scaleRules,
      criteria: latest.criteria,
      gradeGuide: latest.gradeGuide,
      autoAccept: latest.autoAccept,
      reviewNote: latest.reviewNote,
      ...changes,
      changeReason,
      approvalState: state,
      createdBy: ctx.user.id,
    })
    .returning();
  await audit(tx, ctx, {
    entity: "job",
    entityId: job.id,
    departmentId: job.departmentId,
    action: "NEW_VERSION",
    old: { code: job.code, versionNo: latest.versionNo, ...Object.fromEntries(changed.map((k) => [k, latest[k]])) },
    new: { code: job.code, versionNo: v!.versionNo, ...Object.fromEntries(changed.map((k) => [k, changes[k]])) },
    reason: changeReason,
  });
  return v!;
}

export async function createJob(ctx: Ctx, input: z.output<typeof zJobCreate>) {
  return getDb().transaction(async (tx) => {
    const { code, departmentId, category, ...content } = input;
    const [dup] = await tx.select().from(jobs).where(eq(jobs.code, code));
    if (dup) throw conflict("DUPLICATE_JOB_CODE", `Mã ${code} đã tồn tại.`);
    const [d] = await tx.select().from(departments).where(eq(departments.id, departmentId));
    if (!d) throw notFound("Bộ phận");
    const [j] = await tx.insert(jobs).values({ code, departmentId, category }).returning();
    await tx.insert(jobVersions).values({ ...content, jobId: j!.id, versionNo: 1, createdBy: ctx.user.id });
    await audit(tx, ctx, { entity: "job", entityId: j!.id, departmentId, action: "CREATE", new: input });
    return { id: j!.id, code };
  });
}

export async function reviseJob(ctx: Ctx, code: string, input: z.output<typeof zJobPatch>) {
  return getDb().transaction(async (tx) => {
    const v = await addVersion(tx, ctx, await jobForUpdate(tx, code), input.changes, "DRAFT", input.changeReason);
    if (!v) throw invalid("NO_CHANGE", "Không có nội dung nào thay đổi.");
    return { versionId: v.id, versionNo: v.versionNo };
  });
}

/** Quản trị trình duyệt bản nháp; phụ trách có thể gửi đề xuất chỉnh cho mã thuộc bộ phận mình. */
export async function submitJob(ctx: Ctx, code: string, input: z.output<typeof zJobSubmit>) {
  return getDb().transaction(async (tx) => {
    const job = await jobForUpdate(tx, code);
    if (!hasRole(ctx.user, "SYSTEM_ADMIN") && !managesDept(ctx.user, job.departmentId))
      throw forbidden("Chỉ đề xuất được mã thuộc bộ phận mình phụ trách.", "DEPARTMENT_SCOPE_DENIED");
    if (input.changes && Object.keys(input.changes).length) {
      if (!input.note) throw invalid("REASON_REQUIRED", "Cần ghi lý do đề xuất chỉnh sửa.");
      if (!(await addVersion(tx, ctx, job, input.changes, "PROPOSED", input.note)))
        throw invalid("NO_CHANGE", "Không có nội dung nào thay đổi.");
    } else {
      const [v] = await tx
        .update(jobVersions)
        .set({ approvalState: "PROPOSED" })
        .where(and(eq(jobVersions.jobId, job.id), eq(jobVersions.approvalState, "DRAFT")))
        .returning();
      if (!v) throw conflict("NOTHING_TO_SUBMIT", "Không có bản nháp cần trình duyệt.");
      await audit(tx, ctx, {
        entity: "job",
        entityId: job.id,
        departmentId: job.departmentId,
        action: "SUBMIT",
        new: { code, versionNo: v.versionNo },
        reason: input.note,
      });
    }
    await notifyRole(tx, "COMPANY_LEADER", { type: "CATALOG_PROPOSED", title: `Danh mục ${code} chờ phê duyệt`, url: `/catalog/${code}` });
  });
}

async function approveOne(tx: Conn, ctx: Ctx, code: string, effectiveMonth: string, reason: string | null) {
  const job = await jobForUpdate(tx, code);
  if (job.isArchived) throw conflict("JOB_ARCHIVED", `Mã ${code} đã ngừng sử dụng.`);
  const [v] = await tx.select().from(jobVersions).where(pendingOf(job.id)).orderBy(desc(jobVersions.versionNo)).limit(1);
  if (!v) throw conflict("NOTHING_PENDING", `Mã ${code} không có phiên bản chờ duyệt.`);
  await assertPeriodWritable(tx, job.departmentId, effectiveMonth, true);
  const [m] = await tx
    .select({ m: max(jobVersions.effectiveFromMonth) })
    .from(jobVersions)
    .where(and(eq(jobVersions.jobId, job.id), eq(jobVersions.approvalState, "APPROVED")));
  if (m?.m && m.m > effectiveMonth)
    throw conflict("EFFECTIVE_MONTH_CONFLICT", `Mã ${code} đã có phiên bản hiệu lực từ ${m.m}; chọn tháng không sớm hơn.`);
  await tx
    .update(jobVersions)
    .set({ approvalState: "APPROVED", ruleset: "KPI7", effectiveFromMonth: effectiveMonth, approvedBy: ctx.user.id, approvedAt: new Date() })
    .where(eq(jobVersions.id, v.id));
  await audit(tx, ctx, {
    entity: "job",
    entityId: job.id,
    departmentId: job.departmentId,
    action: "APPROVE",
    old: { state: v.approvalState },
    new: { code, versionNo: v.versionNo, complexity: v.complexity, effectiveMonth },
    reason,
  });
}

export async function approveJobs(ctx: Ctx, codes: string[], effectiveMonth: string, rawReason: string | null) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason);
  const unique = [...new Set(codes)].sort();
  await getDb().transaction(async (tx) => {
    for (const code of unique) await approveOne(tx, ctx, code, effectiveMonth, reason);
  });
  return { approved: unique.length };
}

export async function rejectJob(ctx: Ctx, code: string, rawReason: string) {
  assertApprover(ctx.user);
  const reason = approvalReason(ctx.user, rawReason);
  return getDb().transaction(async (tx) => {
    const job = await jobForUpdate(tx, code);
    const [v] = await tx
      .update(jobVersions)
      .set({ approvalState: "DRAFT" })
      .where(and(eq(jobVersions.jobId, job.id), eq(jobVersions.approvalState, "PROPOSED")))
      .returning();
    if (!v) throw conflict("NOTHING_PENDING", "Không có đề xuất đang chờ duyệt.");
    await audit(tx, ctx, {
      entity: "job",
      entityId: job.id,
      departmentId: job.departmentId,
      action: "REJECT",
      new: { code, versionNo: v.versionNo },
      reason,
    });
  });
}

export async function setJobArchived(ctx: Ctx, code: string, archived: boolean, reason: string) {
  return getDb().transaction(async (tx) => {
    const job = await jobForUpdate(tx, code);
    if (job.isArchived === archived) return;
    await tx.update(jobs).set({ isArchived: archived }).where(eq(jobs.id, job.id));
    await audit(tx, ctx, {
      entity: "job",
      entityId: job.id,
      departmentId: job.departmentId,
      action: archived ? "ARCHIVE" : "RESTORE",
      old: { code, isArchived: job.isArchived },
      new: { code, isArchived: archived },
      reason,
    });
  });
}

const HEADERS = {
  code: "Mã công việc",
  department: "Bộ phận",
  category: "Nhóm công việc",
  name: "Tên công việc",
  componentDescription: "Mô tả thành phần",
  unit: "Đơn vị tính",
  nature: "Tính chất",
  complexity: "Độ khó (1-5)",
  acceptanceCriteria: "Tiêu chuẩn nghiệm thu",
  evidenceGuide: "Bằng chứng",
  exclusions: "Phạm vi loại trừ",
  eligiblePositions: "Đối tượng trực tiếp",
} as const;
type Col = keyof typeof HEADERS;
const COLS = Object.keys(HEADERS) as Col[];

/** Nhập bổ sung từ Excel chuẩn hóa. Mọi dòng mới/đổi đều là DỰ THẢO; cột trạng thái trong tệp không tự phê duyệt. */
export async function importCatalog(ctx: Ctx, file: Buffer, commit: boolean) {
  let sheets: Awaited<ReturnType<typeof readXlsx>>;
  try {
    sheets = await readXlsx(file);
  } catch {
    throw invalid("INVALID_XLSX", "Không đọc được tệp. Cần tệp .xlsx chuẩn hóa.");
  }
  const sheet = sheets.find((s) => s.rows[0]?.includes(HEADERS.code) && s.rows[0].includes(HEADERS.complexity));
  if (!sheet) throw invalid("INVALID_XLSX", "Không tìm thấy trang tính có cột “Mã công việc” và “Độ khó (1-5)” ở dòng đầu.");
  const head = sheet.rows[0]!;
  const missing = COLS.filter((k) => !head.includes(HEADERS[k]));
  if (missing.length) throw invalid("INVALID_XLSX", `Thiếu cột: ${missing.map((k) => HEADERS[k]).join(", ")}`);

  return getDb().transaction(async (tx) => {
    const ds = await tx.select().from(departments);
    const count = { created: 0, updated: 0, unchanged: 0, errors: 0 };
    const rows: { line: number; code: string; name: string; action: string; message?: string }[] = [];
    const seen = new Set<string>();
    for (const [i, r] of sheet.rows.slice(1).entries()) {
      const get = (k: Col) => (r[head.indexOf(HEADERS[k])] ?? "").trim();
      const code = get("code");
      if (!code) continue;
      const info = { line: i + 2, code, name: get("name") };
      const dept = ds.find((d) => d.name === get("department") || d.code === get("department"));
      const p = zJobCreate.safeParse({ ...Object.fromEntries(COLS.map((k) => [k, get(k)])), departmentId: dept?.id });
      const [job] = await tx.select().from(jobs).where(eq(jobs.code, code));
      const message = seen.has(code)
        ? "Trùng mã trong tệp"
        : !dept
          ? `Bộ phận "${get("department")}" không tồn tại`
          : !p.success
            ? p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")
            : job && job.departmentId !== dept.id
              ? "Mã đã thuộc bộ phận khác"
              : null;
      seen.add(code);
      if (message || !p.success) {
        count.errors++;
        rows.push({ ...info, action: "ERROR", message: message ?? undefined });
        continue;
      }
      const content = p.data;
      if (!job) {
        count.created++;
        rows.push({ ...info, action: "CREATE" });
        if (commit) {
          const { departmentId, category } = p.data;
          const [j] = await tx.insert(jobs).values({ code, departmentId, category }).returning();
          const c = Object.fromEntries(CONTENT_KEYS.map((k) => [k, content[k]])) as Content;
          await tx.insert(jobVersions).values({ ...c, jobId: j!.id, versionNo: 1, createdBy: ctx.user.id, changeReason: "Nhập từ Excel" });
        }
        continue;
      }
      const latest = await latestVersion(tx, job.id);
      // Mẫu Excel chỉ chứa phần mô tả; ngưỡng, tiêu chí đã khai báo trong phần mềm được giữ nguyên
      if (BASE_KEYS.every((k) => (content[k] ?? null) === (latest[k] ?? null))) {
        count.unchanged++;
        rows.push({ ...info, action: "UNCHANGED" });
      } else {
        count.updated++;
        rows.push({ ...info, action: "NEW_VERSION" });
        if (commit)
          await addVersion(tx, ctx, job, Object.fromEntries(BASE_KEYS.map((k) => [k, content[k]])) as Partial<Content>, "DRAFT", "Nhập từ Excel");
      }
    }
    if (commit && count.errors)
      throw invalid("IMPORT_HAS_ERRORS", `Tệp còn ${count.errors} dòng lỗi, chưa ghi dữ liệu.`, rows.filter((x) => x.action === "ERROR"));
    if (commit) {
      await tx.insert(importBatches).values({ kind: "CATALOG", fileSha256: sha256(file), summary: count, importedBy: ctx.user.id });
      await audit(tx, ctx, { entity: "job", action: "IMPORT", new: count });
    }
    return { committed: commit, sheet: sheet.name, ...count, rows };
  });
}
