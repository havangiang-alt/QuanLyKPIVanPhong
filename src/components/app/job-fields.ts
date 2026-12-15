import type { Field, Value } from "./fields";

type Criterion = { text: string; critical: boolean };
type Content = {
  name: string; componentDescription: string; unit: string; nature: string | null; complexity: number; acceptanceCriteria: string | null; evidenceGuide: string | null; exclusions: string | null; eligiblePositions: string | null;
  scaleUnit: string | null; scaleRules: Record<string, string> | null; criteria: Criterion[]; gradeGuide: Record<string, string> | null; autoAccept: boolean;
};
type Plain = Exclude<keyof Content, "scaleRules" | "criteria" | "gradeGuide" | "autoAccept">;
export const JOB_LABELS: [Plain, string][] = [
  ["name", "Tên công việc"],
  ["componentDescription", "Sản phẩm, nội dung bao gồm"],
  ["complexity", "Độ khó (D)"],
  ["unit", "Đơn vị tính"],
  ["nature", "Tính chất"],
  ["acceptanceCriteria", "Tiêu chí nghiệm thu"],
  ["evidenceGuide", "Minh chứng"],
  ["exclusions", "Không bao gồm"],
  ["eligiblePositions", "Đối tượng áp dụng"],
  ["scaleUnit", "Căn cứ xét quy mô"],
];

const guideText = (g: Record<string, string> | null | undefined, keys: string[]) => keys.filter((k) => g?.[k]).map((k) => `${k.replace(".", ",")}: ${g![k]}`).join("\n");
const criteriaText = (cs: Criterion[] | undefined) => (cs ?? []).map((c) => `${c.critical ? "* " : ""}${c.text}`).join("\n");
const SCALES = ["1", "1.5", "2"];
const GRADES = ["100", "70", "50", "0"];
/** Phần quy tắc hiển thị dạng chữ để xem và so sánh phiên bản */
export const ruleFacts = (j: Content): [string, string][] => [
  ["Ngưỡng hệ số quy mô", guideText(j.scaleRules, SCALES) || "Chưa có ngưỡng được khai báo: chỉ dùng hệ số 1"],
  ["Tiêu chí chấm (* là trọng yếu)", criteriaText(j.criteria)],
  ["Hướng dẫn mức nghiệm thu", guideText(j.gradeGuide, GRADES)],
  ["Tự nghiệm thu khi không có ngoại lệ", j.autoAccept ? "Cho phép" : "Không"],
];

export const jobFields = (j?: Content): Field[] => [
  { name: "name", label: "Tên công việc", required: true, wide: true, value: j?.name ?? "" },
  { name: "componentDescription", label: "Sản phẩm, nội dung bao gồm", type: "textarea", required: true, value: j?.componentDescription ?? "" },
  { name: "complexity", label: "Độ khó (D)", type: "select", required: true, value: j ? String(j.complexity) : "", options: [1, 2, 3, 4, 5].map((d) => ({ value: String(d), label: `D${d}, điểm cơ bản ${d * 2}` })) },
  { name: "unit", label: "Đơn vị tính", required: true, value: j?.unit ?? "Nhiệm vụ độc lập" },
  { name: "nature", label: "Tính chất", value: j?.nature ?? "" },
  { name: "eligiblePositions", label: "Đối tượng áp dụng", value: j?.eligiblePositions ?? "" },
  { name: "acceptanceCriteria", label: "Tiêu chí nghiệm thu", type: "textarea", required: true, value: j?.acceptanceCriteria ?? "" },
  { name: "criteria", label: "Tiêu chí chấm, mỗi dòng một tiêu chí", type: "textarea", value: criteriaText(j?.criteria), hint: "Thêm dấu * ở đầu dòng cho tiêu chí trọng yếu: không đạt thì không được chấm 100%." },
  { name: "scaleUnit", label: "Căn cứ xét quy mô", wide: true, value: j?.scaleUnit ?? "", placeholder: "Ví dụ: số hồ sơ hợp lệ" },
  ...SCALES.map((k): Field => ({ name: `scale${k}`, label: `Ngưỡng áp dụng hệ số ${k.replace(".", ",")}`, wide: k === "1", value: j?.scaleRules?.[k] ?? "", hint: k === "1" ? "Để trống hệ số 1,5 và 2 nếu chưa thống kê đủ; khi đó mã chỉ dùng hệ số 1." : undefined })),
  ...GRADES.map((k): Field => ({ name: `grade${k}`, label: `Khi nào chấm ${k}%`, value: j?.gradeGuide?.[k] ?? "" })),
  { name: "evidenceGuide", label: "Minh chứng", type: "textarea", value: j?.evidenceGuide ?? "" },
  { name: "exclusions", label: "Không bao gồm", type: "textarea", value: j?.exclusions ?? "" },
  { name: "autoAccept", label: "Cho phép tự nghiệm thu việc định kỳ khi không có ngoại lệ", type: "checkbox", wide: true, value: j?.autoAccept ?? false, hint: "Chỉ chạy khi lãnh đạo đã duyệt thời hạn tự nghiệm thu và nhân viên đã nộp kết quả." },
];

const s = (v: Value | undefined) => (typeof v === "string" ? v.trim() : "");
const pick = (v: Record<string, Value>, prefix: string, keys: string[]) => {
  const e = keys.map((k) => [k, s(v[`${prefix}${k}`])] as const).filter(([, x]) => x);
  return e.length ? Object.fromEntries(e) : null;
};
const rules = (v: Record<string, Value>) => ({
  scaleRules: pick(v, "scale", SCALES),
  gradeGuide: pick(v, "grade", GRADES),
  criteria: s(v.criteria).split("\n").map((x) => x.trim()).filter(Boolean).map((x) => ({ critical: x.startsWith("*"), text: x.replace(/^\*\s*/, "") })),
  autoAccept: v.autoAccept === true,
});

/** Toàn bộ nội dung khi thêm mã mới */
export const jobBody = (v: Record<string, Value>) => ({ ...Object.fromEntries(JOB_LABELS.map(([k]) => [k, k === "complexity" ? Number(s(v[k])) : s(v[k])])), ...rules(v) });

/** Chỉ gửi những trường thật sự thay đổi */
export const jobChanges = (v: Record<string, Value>, j: Content) => {
  const r = rules(v);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return {
    ...Object.fromEntries(
      JOB_LABELS.map(([k]) => [k, s(v[k])] as const)
        .filter(([k, x]) => x !== String(j[k] ?? ""))
        .map(([k, x]) => [k, k === "complexity" ? Number(x) : x]),
    ),
    ...(same(r.scaleRules, pick(Object.fromEntries(SCALES.map((k) => [`scale${k}`, j.scaleRules?.[k] ?? ""])), "scale", SCALES)) ? {} : { scaleRules: r.scaleRules }),
    ...(same(r.gradeGuide, pick(Object.fromEntries(GRADES.map((k) => [`grade${k}`, j.gradeGuide?.[k] ?? ""])), "grade", GRADES)) ? {} : { gradeGuide: r.gradeGuide }),
    ...(criteriaText(r.criteria) === criteriaText(j.criteria) ? {} : { criteria: r.criteria }),
    ...(r.autoAccept === j.autoAccept ? {} : { autoAccept: r.autoAccept }),
  };
};
