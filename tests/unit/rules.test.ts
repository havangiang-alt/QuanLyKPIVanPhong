import { describe, expect, it } from "vitest";
import { TASK_STATUSES } from "@/domain/constants";
import { isoWeekLabel, performanceMonthOf, vnDate, weekStartOf } from "@/domain/time";
import { aggregateStatus, findTransition } from "@/domain/transitions";
import { parseCsv, toCsv } from "@/lib/csv";
import { fmt, fmtKpi, fmtRate } from "@/lib/labels";
import { canonicalJson } from "@/server/services/monthly";

describe("Chuyển trạng thái", () => {
  it("không có đường tắt tới đã nghiệm thu hoặc ra khỏi đã hủy", () => {
    for (const s of TASK_STATUSES)
      for (const a of ["EMPLOYEE", "MANAGER"] as const) {
        expect(findTransition(s, "DA_NGHIEM_THU", a)).toBeUndefined();
        expect(findTransition("DA_HUY", s, a)).toBeUndefined();
      }
  });
  it("nhân viên không tự tạm dừng", () => {
    expect(findTransition("DANG_THUC_HIEN", "TAM_DUNG", "EMPLOYEE")).toBeUndefined();
    expect(findTransition("DANG_THUC_HIEN", "TAM_DUNG", "MANAGER")?.noteRequired).toBe(true);
  });
  it("gói nhóm chỉ xong khi mọi người đã nghiệm thu", () => {
    expect(aggregateStatus(["DA_NGHIEM_THU", "CHO_NGHIEM_THU"])).toBe("CHO_NGHIEM_THU");
    expect(aggregateStatus(["DA_NGHIEM_THU", "DA_NGHIEM_THU"])).toBe("DA_NGHIEM_THU");
  });
});

describe("Thời gian Việt Nam", () => {
  it("đổi ngày theo UTC+7", () => expect(vnDate(new Date("2027-01-31T18:00:00Z"))).toBe("2027-02-01"));
  it("tuần ISO bắt đầu thứ Hai", () => {
    expect(weekStartOf("2027-01-03")).toBe("2026-12-28");
    expect(isoWeekLabel("2026-12-28")).toBe("Tuần 53/2026");
    expect(isoWeekLabel("2027-01-04")).toBe("Tuần 01/2027");
  });
  it("việc giao nhau hai tháng ghi một kỳ theo nguyên tắc đã chọn", () => {
    const s = new Date("2027-01-28T01:00:00Z");
    const e = new Date("2027-02-03T10:00:00Z");
    expect(performanceMonthOf(s, e, "END_DATE")).toBe("2027-02");
    expect(performanceMonthOf(s, e, "START_DATE")).toBe("2027-01");
  });
});

describe("Định dạng và tệp", () => {
  it("số theo kiểu Việt Nam; KPI không làm tròn vượt ngưỡng", () => {
    expect(fmt("1234.5")).toBe("1.234,50");
    expect(fmtKpi("89.9999")).toBe("89,99");
    expect(fmtRate("0.7")).toBe("70%");
    expect(fmt(null)).toBe("—");
  });
  it("CSV giữ dấu nháy, tiếng Việt và chặn chèn công thức", () => {
    const csv = toCsv(["a", "b"], [['Lễ "tân", ca 1', "=1+1"], ["x", 5]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(parseCsv(csv)).toEqual([{ a: 'Lễ "tân", ca 1', b: "'=1+1" }, { a: "x", b: "5" }]);
  });
  it("JSON chuẩn hóa không phụ thuộc thứ tự khóa", () => {
    expect(canonicalJson({ b: 1, a: [{ y: null, x: "1" }], c: undefined })).toBe(canonicalJson(JSON.parse('{"a":[{"x":"1","y":null}],"b":1}')));
  });
});
