/** Nạp dữ liệu nền: chỉ thêm phần còn thiếu, không ghi đè thay đổi đã thực hiện trong ứng dụng. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { and, desc, eq, max } from "drizzle-orm";
import { getDb } from "@/db";
import { departments, employees, jobs, jobVersions, kpiPolicies } from "@/db/schema";
import { KPI7 } from "@/domain/kpi";
import { parseCsv, toCsv } from "@/lib/csv";
import { audit } from "./audit";
import { importEmployees } from "./services/org";

interface SourceJob {
  source_stt: number;
  department_code: string;
  code: string;
  category: string;
  name: string;
  component_description: string;
  unit: string;
  nature: string;
  complexity: number;
  acceptance: string;
  evidence_guidance: string;
  exclusions: string;
  eligible_positions: string;
  source_status: string;
  scope_confirmed: boolean;
  policy_approved: boolean;
}
interface SourcePolicy {
  policy_code: string;
  base_points_per_complexity: number;
  scale_factors: number[];
  acceptance_rates: number[];
  bonus_max: number;
  penalty_max: number;
  default_grading: Record<"A" | "B" | "C", { min: number }>;
}

/** Danh mục rà soát của hồ sơ 7 nhóm: 24 mã đề xuất và ghi chú rà soát 64 mã. Tất cả là DRAFT_REVIEW. */
interface Kpi7Catalog {
  status: string;
  new_jobs: { department_code: string; code: string; category: string; name: string; deliverable: string; complexity: number; acceptance: string; scale_unit: string; evidence_guidance: string; exclusions: string; grade_guide: Record<string, string>; blocks_full: string }[];
  review_64: { code: string; clarify: string; risk: string; suggestion: string }[];
}
/** Mã chủ doanh nghiệp quyết định bổ sung và dùng chính thức ngay. */
type OwnerAdditions = {
  note: string;
  decided_on: string;
  effective_from_month: string;
  jobs: { department_code: string; code: string; category: string; name: string; deliverable: string; unit: string; complexity: number; acceptance: string; evidence_guidance: string; exclusions: string; grade_guide: Record<"0" | "50" | "70" | "100", string> }[];
};

const NEW_GROUPS = [
  { code: "NS", name: "Nhân sự" },
  { code: "LX", name: "Lái xe" },
];
/** Nhóm nhân viên tự đề xuất kế hoạch tuần */
const PROPOSAL_GROUPS = ["HC", "NS", "LX"];

const file = (p: string) => path.join(process.cwd(), "seed", p);
const json = <T>(p: string) => JSON.parse(readFileSync(file(p), "utf8")) as T;
export const EMPLOYEE_FILE = "private/employees_21_from_source.csv";

export async function seedReference(opts: { withEmployees: boolean; dryRun?: boolean }) {
  const depts = json<{ code: string; name: string }[]>("public/departments.json");
  const source = json<SourceJob[]>("public/jobs_64.json");
  const policy = json<SourcePolicy>("public/kpi_policy_draft.json");
  const kpi7 = json<Kpi7Catalog>("public/kpi7_catalog.json");
  const owner = json<OwnerAdditions>("public/owner_additions.json");
  const codes = new Set(source.map((j) => j.code));
  if (kpi7.new_jobs.length !== 24 || kpi7.review_64.length !== 64 || kpi7.status !== "DRAFT_REVIEW") throw new Error("Danh mục 7 nhóm không đúng 24 mã đề xuất / 64 mã rà soát. Dừng, không ghi gì.");
  if (depts.length !== 5 || source.length !== 64 || codes.size !== 64 || source.filter((j) => j.policy_approved).length !== 26)
    throw new Error("Dữ liệu nguồn không đúng 5 bộ phận / 64 mã / 26 mã đã duyệt. Dừng, không ghi gì.");

  const db = getDb();
  const added = await db
    .transaction(async (tx) => {
      const n = { departments: 0, jobs: 0, policies: 0, reviews: 0 };
      for (const [i, d] of [...depts, ...NEW_GROUPS].entries())
        n.departments += (await tx.insert(departments).values({ ...d, sortOrder: i + 1, planningMode: PROPOSAL_GROUPS.includes(d.code) ? "PROPOSAL" : "RECURRING" }).onConflictDoNothing({ target: departments.code }).returning()).length;
      const ids = new Map((await tx.select().from(departments)).map((d) => [d.code, d.id]));
      for (const j of source) {
        const [job] = await tx
          .insert(jobs)
          .values({ code: j.code, departmentId: ids.get(j.department_code)!, category: j.category, sourceOrder: j.source_stt })
          .onConflictDoNothing({ target: jobs.code })
          .returning();
        if (!job) continue;
        n.jobs++;
        await tx.insert(jobVersions).values({
          jobId: job.id,
          versionNo: 1,
          name: j.name,
          componentDescription: j.component_description,
          unit: j.unit,
          nature: j.nature,
          complexity: j.complexity,
          acceptanceCriteria: j.acceptance,
          evidenceGuide: j.evidence_guidance,
          exclusions: j.exclusions,
          eligiblePositions: j.eligible_positions,
          sourceStatus: j.source_status,
          scopeConfirmed: j.scope_confirmed,
          // 26 mã kế thừa trạng thái đã chốt của nguồn; 38 mã còn lại giữ dự thảo
          approvalState: j.policy_approved ? "APPROVED" : "DRAFT",
          changeReason: "Nhập từ danh mục nguồn 64 công việc",
        });
      }
      if (!(await tx.$count(kpiPolicies))) {
        await tx.insert(kpiPolicies).values({
          policyCode: policy.policy_code,
          versionNo: 1,
          name: "Quy chế KPI khối văn phòng – chạy thử 2 tháng",
          pointFactor: String(policy.base_points_per_complexity),
          scaleFactors: policy.scale_factors.map(String),
          acceptanceRates: policy.acceptance_rates.map(String),
          aMin: String(policy.default_grading.A.min),
          bMin: String(policy.default_grading.B.min),
          bonusCap: String(policy.bonus_max),
          penaltyCap: String(policy.penalty_max),
          note: "Bản dự thảo từ quy chế nguồn; cần lãnh đạo phê duyệt trước khi áp dụng.",
        });
        n.policies = 1;
      }
      for (const j of kpi7.new_jobs) {
        const [job] = await tx.insert(jobs).values({ code: j.code, departmentId: ids.get(j.department_code)!, category: j.category, sourceOrder: 100 + kpi7.new_jobs.indexOf(j) }).onConflictDoNothing({ target: jobs.code }).returning();
        if (!job) continue;
        n.jobs++;
        await tx.insert(jobVersions).values({
          jobId: job.id,
          versionNo: 1,
          name: j.name,
          componentDescription: j.deliverable,
          unit: "Nhiệm vụ độc lập",
          complexity: j.complexity,
          acceptanceCriteria: j.acceptance,
          evidenceGuide: j.evidence_guidance,
          exclusions: j.exclusions,
          sourceStatus: "Đề xuất mới trong hồ sơ 7 nhóm, chưa phê duyệt",
          scaleUnit: j.scale_unit,
          gradeGuide: j.grade_guide,
          reviewNote: `Cần duyệt ngưỡng hệ số quy mô và tiêu chí. Không được chấm 100% khi: ${j.blocks_full.toLowerCase()}.`,
          changeReason: "Nhập từ danh mục đề xuất 7 nhóm",
        });
      }
      // 64 mã cũ: phiên bản kế thừa giữ nguyên cho kỳ cũ, thêm bản dự thảo để lãnh đạo rà soát theo quy tắc mới
      for (const r of kpi7.review_64) {
        const [job] = await tx.select().from(jobs).where(eq(jobs.code, r.code));
        const vs = job ? await tx.select().from(jobVersions).where(eq(jobVersions.jobId, job.id)).orderBy(desc(jobVersions.versionNo)) : [];
        const last = vs[0];
        if (!job || !last || vs.some((v) => v.ruleset === "KPI7" || v.reviewNote !== null)) continue;
        const reviewNote = `${r.risk}: ${r.clarify}. Đề xuất: ${r.suggestion}.`;
        const pending = vs.find((v) => v.approvalState === "DRAFT" || v.approvalState === "PROPOSED");
        if (pending) await tx.update(jobVersions).set({ reviewNote }).where(eq(jobVersions.id, pending.id));
        else {
          const fresh = { id: undefined, createdAt: undefined, approvedBy: null, approvedAt: null, effectiveFromMonth: null };
          await tx.insert(jobVersions).values({ ...last, ...fresh, versionNo: last.versionNo + 1, approvalState: "DRAFT", reviewNote, changeReason: "Rà soát lại theo quy tắc 7 nhóm" });
          n.reviews++;
        }
      }
      // Mã bổ sung theo quyết định trực tiếp của chủ doanh nghiệp: duyệt sẵn, có audit ghi rõ căn cứ
      for (const j of owner.jobs) {
        const [job] = await tx.insert(jobs).values({ code: j.code, departmentId: ids.get(j.department_code)!, category: j.category, sourceOrder: 200 + owner.jobs.indexOf(j) }).onConflictDoNothing({ target: jobs.code }).returning();
        if (!job) continue;
        n.jobs++;
        await tx.insert(jobVersions).values({
          jobId: job.id,
          versionNo: 1,
          name: j.name,
          componentDescription: j.deliverable,
          unit: j.unit,
          complexity: j.complexity,
          acceptanceCriteria: j.acceptance,
          evidenceGuide: j.evidence_guidance,
          exclusions: j.exclusions,
          sourceStatus: `Bổ sung theo quyết định chủ doanh nghiệp ngày ${owner.decided_on}`,
          scopeConfirmed: true,
          ruleset: "KPI7",
          scaleUnit: j.unit,
          gradeGuide: j.grade_guide,
          approvalState: "APPROVED",
          effectiveFromMonth: owner.effective_from_month,
          approvedAt: new Date(),
          changeReason: owner.note,
        });
        await audit(tx, null, { entity: "job", entityId: job.id, departmentId: job.departmentId, action: "APPROVE", new: { code: j.code, versionNo: 1, complexity: j.complexity, effectiveMonth: owner.effective_from_month }, reason: owner.note });
      }
      if (!(await tx.$count(kpiPolicies, eq(kpiPolicies.calcMode, "KPI7")))) {
        const [last] = await tx.select({ v: max(kpiPolicies.versionNo) }).from(kpiPolicies);
        await tx.insert(kpiPolicies).values({
          policyCode: "KPI-7N",
          versionNo: (last?.v ?? 0) + 1,
          name: "Quy tắc KPI 7 nhóm – chạy thử",
          calcMode: "KPI7",
          pointFactor: KPI7.pointFactor,
          scaleFactors: [...KPI7.scaleFactors],
          acceptanceRates: [...KPI7.acceptanceRates],
          aMin: "100",
          bMin: "80",
          bonusCap: "0",
          penaltyCap: "0",
          note: "Ngưỡng 100/80 là tham khảo cho chạy thử, cần lãnh đạo phê duyệt. Không áp dụng điểm cộng/trừ.",
        });
        n.policies++;
      }
      if (n.departments + n.jobs + n.policies + n.reviews) await audit(tx, null, { entity: "seed", action: "SEED", new: n });
      if (opts.dryRun) throw new DryRun(n);
      return n;
    })
    .catch((e: unknown) => {
      if (e instanceof DryRun) return e.counts;
      throw e;
    });

  let staff: { created: number; skipped: string | null } = { created: 0, skipped: null };
  if (opts.withEmployees) {
    if (!existsSync(file(EMPLOYEE_FILE))) staff.skipped = `Không có tệp seed/${EMPLOYEE_FILE}; nhập nhân sự tại màn hình Nhân sự.`;
    else {
      const all = parseCsv(readFileSync(file(EMPLOYEE_FILE), "utf8"));
      if (all.length !== 21) throw new Error(`Tệp nhân sự có ${all.length} dòng, cần đúng 21.`);
      const known = (await db.select({ c: employees.employeeCode }).from(employees)).map((e) => e.c);
      const fresh = all.filter((r) => !known.includes(r.employee_code!));
      // Khi chạy thử trên CSDL trống, bộ phận chưa được ghi nên chỉ đếm
      if (fresh.length && opts.dryRun) staff.created = fresh.length;
      else if (fresh.length) {
        const head = Object.keys(fresh[0]!);
        staff = { created: (await importEmployees(null, { csv: toCsv(head, fresh.map((r) => head.map((h) => r[h]))), commit: true })).created, skipped: null };
      }
    }
  }

  const total = {
    departments: await db.$count(departments),
    jobs: await db.$count(jobs),
    approvedJobs: (await db.selectDistinct({ id: jobVersions.jobId }).from(jobVersions).where(eq(jobVersions.approvalState, "APPROVED"))).length,
    /** Mã được lãnh đạo duyệt trong phần mềm, dùng được cho kỳ theo quy tắc 7 nhóm */
    kpi7Jobs: (await db.selectDistinct({ id: jobVersions.jobId }).from(jobVersions).where(and(eq(jobVersions.approvalState, "APPROVED"), eq(jobVersions.ruleset, "KPI7")))).length,
    employees: await db.$count(employees),
  };
  return { added: { ...added, employees: staff.created }, note: staff.skipped, total };
}

class DryRun extends Error {
  constructor(public counts: { departments: number; jobs: number; policies: number; reviews: number }) {
    super("dry-run");
  }
}
