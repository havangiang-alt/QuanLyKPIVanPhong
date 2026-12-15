import type { TaskStatus } from "./constants";

type Actor = "EMPLOYEE" | "MANAGER";
interface Rule {
  from: TaskStatus[];
  to: TaskStatus;
  actors: Actor[];
  noteRequired: boolean;
}

/**
 * Các chuyển trạng thái thủ công theo 03_WORKFLOWS.md mục B.
 * Nộp kết quả, nghiệm thu, trả lại, hủy và mở lại đi qua nghiệp vụ riêng (có điều kiện kèm theo).
 */
const RULES: Rule[] = [
  { from: ["CHUA_THUC_HIEN"], to: "DANG_THUC_HIEN", actors: ["EMPLOYEE", "MANAGER"], noteRequired: false },
  { from: ["CHUA_THUC_HIEN", "DANG_THUC_HIEN"], to: "CHO_XU_LY", actors: ["EMPLOYEE", "MANAGER"], noteRequired: true },
  { from: ["DANG_THUC_HIEN", "CHO_XU_LY"], to: "TAM_DUNG", actors: ["MANAGER"], noteRequired: true },
  { from: ["CHO_XU_LY"], to: "DANG_THUC_HIEN", actors: ["EMPLOYEE", "MANAGER"], noteRequired: true },
  { from: ["TAM_DUNG"], to: "DANG_THUC_HIEN", actors: ["MANAGER"], noteRequired: true },
];

export const findTransition = (from: TaskStatus, to: TaskStatus, actor: Actor) =>
  RULES.find((r) => r.to === to && r.from.includes(from) && r.actors.includes(actor));

export const allowedTransitions = (from: TaskStatus, actor: Actor) =>
  RULES.filter((r) => r.from.includes(from) && r.actors.includes(actor)).map((r) => ({ to: r.to, noteRequired: r.noteRequired }));

export const CANCELLABLE: TaskStatus[] = ["CHUA_THUC_HIEN", "DANG_THUC_HIEN", "CHO_XU_LY", "TAM_DUNG"];

/** Trạng thái tổng của gói nhiều người: chưa xong khi còn bất kỳ ai chưa nghiệm thu. */
export function aggregateStatus(statuses: TaskStatus[]): TaskStatus {
  const all = (s: TaskStatus) => statuses.every((x) => x === s);
  const any = (s: TaskStatus) => statuses.includes(s);
  if (all("DA_NGHIEM_THU")) return "DA_NGHIEM_THU";
  if (all("DA_HUY")) return "DA_HUY";
  if (all("CHUA_THUC_HIEN")) return "CHUA_THUC_HIEN";
  if (statuses.every((s) => s === "CHO_NGHIEM_THU" || s === "DA_NGHIEM_THU")) return "CHO_NGHIEM_THU";
  if (any("TAM_DUNG")) return "TAM_DUNG";
  if (any("CHO_XU_LY")) return "CHO_XU_LY";
  return "DANG_THUC_HIEN";
}
