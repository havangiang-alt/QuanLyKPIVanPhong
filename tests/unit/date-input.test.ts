import { describe, expect, it } from "vitest";
import { isoToVn, parseTime, parseVnDate } from "@/lib/date-input";

describe("ô ngày dd/mm/yyyy", () => {
  it("đọc nhiều cách gõ", () => {
    expect(parseVnDate("18/12/2026")).toBe("2026-12-18");
    expect(parseVnDate("5/3/2027")).toBe("2027-03-05");
    expect(parseVnDate("05-03-27")).toBe("2027-03-05");
    expect(parseVnDate("05.03.2027")).toBe("2027-03-05");
    expect(parseVnDate("05032027")).toBe("2027-03-05");
  });
  it("từ chối ngày không có thật và kiểu tháng/ngày", () => {
    expect(parseVnDate("12/18/2026")).toBeNull();
    expect(parseVnDate("30/02/2027")).toBeNull();
    expect(parseVnDate("29/02/2028")).toBe("2028-02-29");
    expect(parseVnDate("abc")).toBeNull();
  });
  it("hiển thị lại dạng dd/mm/yyyy", () => expect(isoToVn("2026-12-18")).toBe("18/12/2026"));
});

describe("ô giờ", () => {
  it("9h, 9:00, 9h30, 0930 đều hợp lệ", () => {
    for (const [t, want] of [["9", "09:00"], ["9h", "09:00"], ["9:00", "09:00"], ["9h30", "09:30"], ["9.30", "09:30"], ["0930", "09:30"], ["17:00", "17:00"], ["9 giờ 15", "09:15"], ["9g", "09:00"]])
      expect(parseTime(t!), t).toBe(want);
  });
  it("giờ sai bị từ chối", () => {
    for (const t of ["24:00", "9:60", "chín giờ", ""]) expect(parseTime(t), t).toBeNull();
  });
});
