/** Chuyển đổi ngày giờ người dùng gõ (dd/mm/yyyy, 9h30…) sang dạng máy chủ nhận (yyyy-mm-dd, HH:mm). */

/** yyyy-mm-dd → dd/mm/yyyy */
export const isoToVn = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/** Nhận 5/3/2027, 05-03-2027, 05.03.2027, 05032027; năm 2 chữ số hiểu là 20xx. Ngày không có thật → null. */
export function parseVnDate(text: string): string | null {
  const s = text.trim();
  let m = /^(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2}|\d{4})$/.exec(s);
  if (!m) m = /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return null;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d > last) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Nhận 9, 9h, 9g, 9:30, 9h30, 9.30, 0930, 9 giờ 30 → HH:mm. Sai giờ → null. */
export function parseTime(text: string): string | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, " ");
  let m = /^(\d{1,2})(?:\s*(?::|h|g|\.|giờ)\s*(\d{1,2})?)?\s*(?:p|ph|phút)?$/.exec(s);
  if (!m) m = /^(\d{2})(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] === undefined ? 0 : Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
}
