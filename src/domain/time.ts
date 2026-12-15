/** Thời gian nghiệp vụ theo Asia/Ho_Chi_Minh (UTC+7, không có giờ mùa hè). Lưu UTC. */
const VN_OFFSET_MS = 7 * 3600_000;

/** Ngày YYYY-MM-DD theo giờ Việt Nam */
export const vnDate = (d: Date = new Date()) => new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
export const vnMonth = (d: Date = new Date()) => vnDate(d).slice(0, 7);

/** Ghép ngày + giờ Việt Nam thành thời điểm UTC */
export const fromVn = (date: string, time = "00:00") => new Date(`${date}T${time}:00+07:00`);

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 = thứ Hai … 7 = Chủ nhật */
export const isoWeekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Thứ Hai của tuần ISO chứa ngày đã cho */
export const weekStartOf = (date: string) => addDays(date, 1 - isoWeekday(date));

export function isoWeekLabel(weekStart: string): string {
  const thursday = addDays(weekStart, 3);
  const year = thursday.slice(0, 4);
  const first = weekStartOf(`${year}-01-04`);
  const n = Math.round((Date.parse(weekStart) - Date.parse(first)) / (7 * 86400_000)) + 1;
  return `Tuần ${String(n).padStart(2, "0")}/${year}`;
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export type MonthRule = "END_DATE" | "START_DATE";

/** Kỳ ghi điểm: mặc định đề xuất theo ngày kết thúc đơn vị công việc (DEC-06/BLOCK-06). */
export const performanceMonthOf = (startAt: Date, dueAt: Date, rule: MonthRule) =>
  vnMonth(rule === "START_DATE" ? startAt : dueAt);
