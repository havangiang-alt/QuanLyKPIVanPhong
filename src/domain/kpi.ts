/**
 * Công thức KPI theo 01_nghiep_vu/02_KPI_RULEBOOK.md — đối chiếu với 04_kiem_thu/REFERENCE_CALCULATOR.py.
 * Mọi phép tính dùng Decimal; chỉ làm tròn khi lưu 6 số lẻ (điểm) hoặc khi hiển thị.
 */
import DecimalJs from "decimal.js";

export const Decimal = DecimalJs.clone({ precision: 40, rounding: DecimalJs.ROUND_HALF_UP });
export type Dec = InstanceType<typeof Decimal>;
type Num = string | number | Dec;

export class KpiRuleError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export interface PolicyParams {
  pointFactor: string;
  scaleFactors: string[];
  acceptanceRates: string[];
  aMin: string;
  bMin: string;
  bonusCap: string;
  penaltyCap: string;
}

const inSet = (v: Dec, set: string[]) => set.some((x) => v.eq(x));

/** B = D × hệ số quy đổi (mặc định 2) */
export function basePoints(complexity: number, pointFactor: Num): Dec {
  if (!Number.isInteger(complexity) || complexity < 1 || complexity > 5)
    throw new KpiRuleError("COMPLEXITY_INVALID", "Độ phức tạp phải là số nguyên từ 1 đến 5.");
  const f = new Decimal(pointFactor);
  if (f.lte(0)) throw new KpiRuleError("POINT_FACTOR_INVALID", "Điểm quy đổi phải lớn hơn 0.");
  return f.mul(complexity);
}

/** Các tham số đã thống nhất của quy tắc 7 nhóm (01_NGHIEP_VU/02_SCORE_RULEBOOK.md). */
export const KPI7 = { pointFactor: "2", scaleFactors: ["1", "1.5", "2"], acceptanceRates: ["0", "0.5", "0.7", "1"] } as const;

/** Quy tắc 7 nhóm: mỗi đầu ra độc lập là một việc, không nhân theo số ca, số chuyến hay số lần tích checklist. */
export function assertSingleUnit(units: Num) {
  if (!new Decimal(units).eq(1))
    throw new KpiRuleError("UNIT_NOT_ALLOWED", "Quy tắc 7 nhóm không nhân số lượng. Mỗi đầu ra độc lập là một việc; khối lượng lớn thể hiện bằng hệ số quy mô được duyệt.");
}

/** Hệ số quy mô khác 1 chỉ dùng được khi mã đã có ngưỡng được phê duyệt cho đúng mức đó. */
export function assertScaleApproved(scale: Num, rules: Record<string, string> | null | undefined) {
  const q = new Decimal(scale);
  if (!q.eq(1) && !rules?.[q.toString()]?.trim())
    throw new KpiRuleError("SCALE_THRESHOLD_NOT_APPROVED", `Mã này chưa có ngưỡng được phê duyệt cho hệ số ${q.toString().replace(".", ",")}. Hiện chỉ dùng được hệ số 1.`);
}

/** Tiêu chí trọng yếu không đạt thì không được nghiệm thu 100%. */
export function assertCriteria(criteria: { text: string; critical: boolean }[], passed: boolean[] | null | undefined, rate: Num) {
  if (!criteria.length) return null;
  if (passed?.length !== criteria.length) throw new KpiRuleError("CRITERIA_REQUIRED", "Đánh giá đạt/không đạt cho tất cả tiêu chí của việc.");
  const results = criteria.map((c, i) => ({ ...c, passed: passed[i]! }));
  const failed = results.filter((r) => r.critical && !r.passed);
  if (failed.length && new Decimal(rate).eq(1))
    throw new KpiRuleError("CRITICAL_NOT_MET", `Tiêu chí trọng yếu chưa đạt nên không thể nghiệm thu 100%: ${failed.map((x) => x.text).join("; ")}`);
  return results;
}

/** Điểm gói = B × U × Q (chế độ KPI7 luôn có U = 1) */
export function packagePoints(i: { complexity: number; units: Num; scale: Num }, p: Pick<PolicyParams, "pointFactor" | "scaleFactors">): Dec {
  const u = new Decimal(i.units);
  const q = new Decimal(i.scale);
  if (u.lte(0)) throw new KpiRuleError("UNITS_INVALID", "Số đơn vị công việc phải lớn hơn 0.");
  if (!inSet(q, p.scaleFactors))
    throw new KpiRuleError("SCALE_INVALID", `Hệ số quy mô phải thuộc chính sách: ${p.scaleFactors.join("; ")}.`);
  return basePoints(i.complexity, p.pointFactor).mul(u).mul(q);
}

/** Chia đều 1/N, phần lẻ dồn vào người đầu để tổng đúng bằng 1. */
export function equalShares(n: number): string[] {
  const each = new Decimal(1).div(n).toDecimalPlaces(12, Decimal.ROUND_DOWN);
  return Array.from({ length: n }, (_, i) => (i === 0 ? new Decimal(1).minus(each.mul(n - 1)) : each).toFixed(12));
}

/** Chia điểm gói theo tỷ phần; tổng điểm chia luôn bằng đúng điểm gói (không nhân đôi, không hao hụt). */
export function allocatePoints(total: Num, shares: string[]): { total: string; parts: string[] } {
  const ds = shares.map((s) => new Decimal(s));
  if (!ds.length || ds.some((s) => s.lte(0) || s.gt(1)) || !ds.reduce((a, b) => a.add(b), new Decimal(0)).eq(1))
    throw new KpiRuleError("INVALID_ALLOCATION", "Tổng tỷ phần phân bổ của gói phải đúng 100%, mỗi người lớn hơn 0%.");
  const t = new Decimal(total).toDecimalPlaces(6);
  const parts = ds.map((s) => t.mul(s).toDecimalPlaces(6));
  const diff = t.minus(parts.reduce((a, b) => a.add(b), new Decimal(0)));
  parts[0] = parts[0]!.add(diff);
  return { total: t.toFixed(6), parts: parts.map((p) => p.toFixed(6)) };
}

/** A = G × R */
export function awardedPoints(assigned: Num, rate: Num, p: Pick<PolicyParams, "acceptanceRates">): Dec {
  const r = new Decimal(rate);
  if (!inSet(r, p.acceptanceRates))
    throw new KpiRuleError("ACCEPTANCE_RATE_INVALID", "Tỷ lệ nghiệm thu không thuộc chính sách đang hiệu lực.");
  return new Decimal(assigned).mul(r);
}

export type Grade = "A" | "B" | "C";

export function assertThresholds(aMin: Num, bMin: Num) {
  const a = new Decimal(aMin);
  const b = new Decimal(bMin);
  if (!(a.gt(b) && b.gte(0)))
    throw new KpiRuleError("GRADE_THRESHOLDS_OVERLAP", "Ngưỡng A phải lớn hơn ngưỡng B và ngưỡng B không âm.");
}

/** A=[A_min,∞), B=[B_min,A_min), C=[0,B_min) */
export function gradeOf(score: Num, aMin: Num, bMin: Num): Grade {
  assertThresholds(aMin, bMin);
  const s = new Decimal(score);
  return s.gte(aMin) ? "A" : s.gte(bMin) ? "B" : "C";
}

export interface MonthResult {
  raw: Dec;
  bonusApplied: Dec;
  penaltyApplied: Dec;
  score: Dec;
  grade: Grade;
}

/** KPI = MAX(0; 100×ΣA/T + MIN(10; thưởng) − MIN(15; phạt)) */
export function monthKpi(
  i: { awarded: Num; target: Num | null | undefined; bonus?: Num; penalty?: Num },
  p: Pick<PolicyParams, "aMin" | "bMin" | "bonusCap" | "penaltyCap">,
): MonthResult {
  if (i.target == null || new Decimal(i.target).lte(0))
    throw new KpiRuleError("TARGET_NOT_APPROVED", "Chưa có điểm KPI tối thiểu được duyệt.");
  const awarded = new Decimal(i.awarded);
  const bonus = new Decimal(i.bonus ?? 0);
  const penalty = new Decimal(i.penalty ?? 0);
  if (awarded.lt(0) || bonus.lt(0) || penalty.lt(0)) throw new KpiRuleError("NEGATIVE_INPUT", "Điểm không được âm.");
  const raw = awarded.mul(100).div(i.target);
  const bonusApplied = Decimal.min(p.bonusCap, bonus);
  const penaltyApplied = Decimal.min(p.penaltyCap, penalty);
  const score = Decimal.max(0, raw.add(bonusApplied).minus(penaltyApplied));
  return { raw, bonusApplied, penaltyApplied, score, grade: gradeOf(score, p.aMin, p.bMin) };
}

export const sumDec = (xs: Num[]) => xs.reduce<Dec>((a, b) => a.add(b), new Decimal(0));
