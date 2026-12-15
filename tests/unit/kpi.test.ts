import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { allocatePoints, assertThresholds, awardedPoints, equalShares, gradeOf, monthKpi, packagePoints, sumDec } from "@/domain/kpi";

const P = { pointFactor: "2", scaleFactors: ["1", "1.5", "2"], acceptanceRates: ["0", "0.5", "0.7", "1"], aMin: "95", bMin: "80", bonusCap: "10", penaltyCap: "15" };
const G = (complexity: number, units: string, scale = "1") => packagePoints({ complexity, units, scale }, P).toString();
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as { code?: string }).code;
  }
};

describe("Ví dụ kiểm chứng trong quy chế", () => {
  it.each([
    ["VD-01 SK.02", 4, "1", "1.5", "0.7", "12", "8.4"],
    ["VD-02 LET.01", 3, "5", "1", "1", "30", "30"],
    ["VD-03 TAP.01", 3, "4", "1", "0.7", "24", "16.8"],
    ["VD-04 BEP.02", 4, "5", "1", "1", "40", "40"],
    ["VD-05 BEP.01", 3, "5", "1", "0.7", "30", "21"],
    ["VD-06 BAV.03", 2, "10", "1", "1", "40", "40"],
  ])("%s", (_n, d, u, q, r, g, a) => {
    expect(G(d, u, q)).toBe(g);
    expect(awardedPoints(g, r, P).toString()).toBe(a);
  });

  it("VD-07 chia gói 2 người không nhân đôi điểm", () => {
    const r = allocatePoints(G(5, "1", "2"), equalShares(2));
    expect(r.parts.map(Number)).toEqual([10, 10]);
    expect(Number(r.total)).toBe(20);
  });

  it("VD-08 tổng tháng 93,4: B theo 95/80, A theo 90/80", () => {
    const i = { awarded: "91.4", target: "100", bonus: "3", penalty: "1" };
    expect(monthKpi(i, P)).toMatchObject({ grade: "B" });
    expect(monthKpi(i, P).score.toString()).toBe("93.4");
    expect(monthKpi(i, { ...P, aMin: "90" }).grade).toBe("A");
  });

  it("VD-10 ranh giới ngưỡng không làm tròn", () => {
    expect(["79.9999", "80", "89.9999", "90", "108"].map((s) => gradeOf(s, "90", "80"))).toEqual(["C", "B", "B", "A", "A"]);
  });

  it("VD-12 không chia cho mục tiêu trống hoặc 0", () => {
    expect(code(() => monthKpi({ awarded: "80", target: null }, P))).toBe("TARGET_NOT_APPROVED");
    expect(code(() => monthKpi({ awarded: "80", target: "0" }, P))).toBe("TARGET_NOT_APPROVED");
  });
});

describe("Ràng buộc", () => {
  it("UAT-KPI-07 giới hạn cộng 10, trừ 15", () => {
    const r = monthKpi({ awarded: "100", target: "100", bonus: "20", penalty: "20" }, P);
    expect([r.bonusApplied, r.penaltyApplied, r.score].map(String)).toEqual(["10", "15", "95"]);
  });
  it("KPI không âm", () => expect(monthKpi({ awarded: "0", target: "100", penalty: "15" }, P).score.toString()).toBe("0"));
  it("UAT-KPI-08 từ chối Q, R ngoài chính sách", () => {
    expect(code(() => G(4, "1", "3"))).toBe("SCALE_INVALID");
    expect(code(() => awardedPoints("10", "0.6", P))).toBe("ACCEPTANCE_RATE_INVALID");
  });
  it("UAT-KPI-11 tổng tỷ phần phải đúng 100%", () => {
    expect(code(() => allocatePoints("20", ["0.6", "0.6"]))).toBe("INVALID_ALLOCATION");
    expect(code(() => allocatePoints("20", ["1", "0"]))).toBe("INVALID_ALLOCATION");
  });
  it("ngưỡng ABC chồng lấn bị chặn", () => expect(code(() => assertThresholds("80", "80"))).toBe("GRADE_THRESHOLDS_OVERLAP"));
  it("chia lẻ cho 3–7 người vẫn đúng tổng", () => {
    for (let n = 1; n <= 7; n++) {
      const s = equalShares(n);
      expect(sumDec(s).toString()).toBe("1");
      expect(sumDec(allocatePoints("10", s).parts).toString()).toBe("10");
    }
  });
});

/** So từng kết quả với bộ tính độc lập 04_kiem_thu/REFERENCE_CALCULATOR.py (Python Decimal). */
describe("Đối chiếu bộ tính tham chiếu", () => {
  const cases = Array.from({ length: 400 }, (_, i) => ({
    d: (i % 5) + 1,
    u: String(((i * 37) % 200) / 10 + 0.1),
    q: P.scaleFactors[i % 3]!,
    r: P.acceptanceRates[i % 4]!,
    t: String(((i * 53) % 900) / 10 + 10),
    b: String((i * 7) % 20),
    p: String((i * 11) % 25),
    a: i % 2 ? "95" : "90",
  }));
  const py = `
import sys, json
sys.path.insert(0, '04_kiem_thu')
import REFERENCE_CALCULATOR as c
out = []
for x in json.load(sys.stdin):
    g = c.assigned_points(x['d'], x['u'], x['q']); a = c.awarded_points(g, x['r'])
    m = c.calc_month(a, x['t'], x['b'], x['p'], a_min=x['a'])
    out.append([str(g.normalize()), str(a.normalize()), format(m['score'], '.12f'), m['grade']])
print(json.dumps(out))`;
  const run = ["python", "python3"].map((bin) => spawnSync(bin, ["-X", "utf8", "-c", py], { input: JSON.stringify(cases), encoding: "utf8" })).find((r) => r.status === 0);

  it.skipIf(!run)("400 tổ hợp khớp điểm giao, điểm đạt, KPI và xếp loại", () => {
    const expected = JSON.parse(run!.stdout) as [string, string, string, string][];
    cases.forEach((x, i) => {
      const g = packagePoints({ complexity: x.d, units: x.u, scale: x.q }, P);
      const a = awardedPoints(g, x.r, P);
      const m = monthKpi({ awarded: a, target: x.t, bonus: x.b, penalty: x.p }, { ...P, aMin: x.a });
      const [eg, ea, es, grade] = expected[i]!;
      expect(g.eq(eg) && a.eq(ea), `ca ${i}`).toBe(true);
      expect([m.score.toFixed(12), m.grade], `ca ${i}`).toEqual([es, grade]);
    });
  });
});
