/** Quy tắc 7 nhóm: 50 kịch bản trong docs/kpi-7groups-upgrade/04_KIEM_THU/UAT_CASES_50.csv, chạy qua route handler với PostgreSQL thật. */
import { and, eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db";
import { departments, jobVersions, kpiPolicies, qualityFindings, shifts, taskAssignments, taskReviews, taskScoreLedger, vehicleBookings, vehicles, workPackages } from "@/db/schema";
import { Decimal } from "@/domain/kpi";
import { addDays, fromVn, vnDate, vnMonth, weekStartOf } from "@/domain/time";
import { SAFETY_ITEMS } from "@/lib/vehicle-items";
import { seedReference } from "@/server/seed";
import { AUTO_DAILY_LABEL } from "@/lib/labels";
import { autoAccept, autoCompleteDaily, recurringDrafts, runJobs } from "@/server/services/jobs";
import { createSession } from "@/server/session";
import { Actor, actor, call, code, ok } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

/** Dùng tháng chưa được bộ kiểm thử khác dùng tới */
const M = "2028-03";
const W1 = "2028-03-06";
const W2 = "2028-03-13";
let it_: Actor, leader: Actor, head: Actor, acc: Actor, acc2: Actor;
let hc1: Actor, hc2: Actor, ns1: Actor, lx1: Actor, lx2: Actor, bv1: Actor, bv2: Actor, tv1: Actor, lt1: Actor, nb1: Actor;
const dept: Record<string, string> = {};
const at = (d: string, h = "17:00") => fromVn(d, h).toISOString();

const body = (who: Actor[], over: J = {}) => ({
  departmentCode: "HC", workWeekStart: W1, jobCode: "SK.02", title: "Xây dựng kịch bản", expectedOutput: "Kịch bản hoàn chỉnh", startAt: at(W1, "08:00"), dueAt: at(addDays(W1, 4)),
  scaleFactor: "1", assignees: who.map((w) => ({ employeeId: w.employeeId })), adHocReason: "Phát sinh trong tuần", ...over,
});
async function give(who: Actor[], over: J = {}) {
  const r = ok(await head.post("/tasks", body(who, { scopeKey: `Phạm vi ${Math.random()}`, ...over })));
  const d: J = ok(await head.get(`/tasks/${r.id}`));
  return { id: r.id as string, d, asg: (w: Actor) => d.assignments.find((a: J) => a.employeeId === w.employeeId).id as string, points: (w: Actor) => Number(d.assignments.find((a: J) => a.employeeId === w.employeeId).assignedPoints) };
}
async function submit(who: Actor, id: string) {
  ok(await who.post(`/me/tasks/${id}/progress`, { status: "DANG_THUC_HIEN" }));
  ok(await who.post(`/me/tasks/${id}/submit`, { completionNote: "Đã hoàn thành công việc" }));
}
const accept = (id: string, rate: string, extra: J = {}, headers?: Record<string, string>, who = head) => who.post(`/reviews/${id}`, { outcome: "ACCEPT", acceptanceRate: rate, comment: "Nhận xét nghiệm thu", criteriaPassed: [true, true], ...extra }, headers);
const target = async (who: Actor, points: string, month = M) => {
  const t = ok(await head.put(`/kpi/targets/${who.employeeId}/${month}`, { monthlyPoints: points, reason: "Mục tiêu kiểm thử" }));
  ok(await leader.post(`/kpi/targets/${t.id}/approve`));
};
const preview = async (d: string, month = M): Promise<J> => ok(await head.get(`/monthly/previews?departmentId=${dept[d]}&month=${month}`));
const row = (p: J, who: Actor): J => p.rows.find((r: J) => r.employeeId === who.employeeId);
const ledgerOf = async (assignmentId: string) => (await getDb().select().from(taskScoreLedger).where(eq(taskScoreLedger.assignmentId, assignmentId)).orderBy(taskScoreLedger.createdAt)).map((x) => [x.entryKind, Number(x.delta)]);
const setting = async (key: string, value: unknown) => {
  ok(await it_.put(`/admin/settings/${key}`, { value }));
  ok(await leader.post(`/admin/settings/${key}/decide`, { approve: true }));
};

beforeAll(async () => {
  await seedReference({ withEmployees: false });
  it_ = await actor(["SYSTEM_ADMIN"], { name: "IT Test" });
  leader = await actor(["COMPANY_LEADER"], { name: "Lãnh đạo 7N" });
  head = await actor(["OFFICE_HEAD"], { name: "Trưởng phòng HC" });
  acc = await actor(["ACCOUNTANT"], { name: "Kế toán 1" });
  acc2 = await actor(["ACCOUNTANT"], { name: "Kế toán 2" });
  for (const d of ok(await head.get("/departments")).items) dept[d.code] = d.id;
  const title: Record<string, string> = { HC: "Nhân viên hành chính", NS: "Nhân viên nhân sự", LX: "Lái xe", LT: "Lễ tân", TV: "Tạp vụ", BV: "Bảo vệ", BEP: "Bếp chính" };
  for (const [c, t] of Object.entries(title)) {
    const had: string[] = ok(await it_.get("/departments")).items.find((d: J) => d.code === c).positions;
    ok(await it_.patch(`/departments/${dept[c]}`, { positions: [...new Set([...had, t])] }));
  }
  const staff = async (c: string, n: string) => actor(["EMPLOYEE"], { name: `NV ${n}`, employeeId: ok(await it_.post("/employees", { employeeCode: n, fullName: `Nhân viên ${n}`, jobTitle: title[c], departmentId: dept[c] })).id });
  [hc1, hc2, ns1, lx1, lx2, bv1, bv2, tv1, lt1, nb1] = (await Promise.all([staff("HC", "K7-HC1"), staff("HC", "K7-HC2"), staff("NS", "K7-NS1"), staff("LX", "K7-LX1"), staff("LX", "K7-LX2"), staff("BV", "K7-BV1"), staff("BV", "K7-BV2"), staff("TV", "K7-TV1"), staff("LT", "K7-LT1"), staff("BEP", "K7-NB1")])) as [Actor, Actor, Actor, Actor, Actor, Actor, Actor, Actor, Actor, Actor];
  await setting("pilot_start_month", "2027-01");
  await setting("performance_month_rule", "END_DATE");
});
afterAll(closeDb);

describe("Danh mục và chính sách ở trạng thái dự thảo", () => {
  it("88 mã: không mã nào dùng được cho kỳ mới khi chưa có lãnh đạo duyệt; 24 mã NS/LX là dự thảo", async () => {
    const list = ok(await head.get("/catalog?month=2028-03")).items as J[];
    const of = (c: string) => list.filter((x) => x.departmentCode === c);
    expect([of("NS").length, of("LX").length]).toEqual([14, 10]);
    expect([...of("NS"), ...of("LX")].every((x) => !x.officialEnabled && x.approvalState === "DRAFT" && x.reviewNote)).toBe(true);
    const inherited = await getDb().select().from(jobVersions).where(and(eq(jobVersions.approvalState, "APPROVED"), eq(jobVersions.ruleset, "LEGACY")));
    expect(inherited).toHaveLength(26);
  });

  it("lãnh đạo duyệt chính sách 7 nhóm 100/80, không có điểm cộng/trừ", async () => {
    const p = (await getDb().select().from(kpiPolicies).where(and(eq(kpiPolicies.calcMode, "KPI7"), eq(kpiPolicies.aMin, "100"))))[0]!;
    expect([p.approvalState, Number(p.bMin), Number(p.bonusCap), Number(p.penaltyCap), p.pointFactor]).toEqual(["DRAFT", 80, 0, 0, "2.0000"]);
    expect(code(await head.post(`/kpi/policies/${p.id}/approve`, { effectiveMonth: "2028-01" }))).toBe("403 PERMISSION_DENIED");
    ok(await leader.post(`/kpi/policies/${p.id}/approve`, { effectiveMonth: "2028-01" }));
    expect((await preview("HC")).policy).toMatchObject({ calcMode: "KPI7", aMin: "100.0000" });
    expect(code(await head.post("/adjustments", { employeeId: hc1.employeeId, performanceMonth: M, adjustmentKind: "BONUS", amount: "5", reason: "Đề nghị cộng điểm", sourceRef: "Biên bản" }))).toBe("409 ADJUSTMENT_DISABLED");
  });

  it("duyệt mã kèm ngưỡng hệ số và tiêu chí trọng yếu", async () => {
    const rules = { scaleUnit: "Số phân đoạn", scaleRules: { "1": "Đến 5 phân đoạn", "1.5": "6–10 phân đoạn", "2": "Trên 10 phân đoạn" }, criteria: [{ text: "Đủ nội dung được duyệt", critical: true }, { text: "Trình bày đúng mẫu", critical: false }] };
    ok(await head.patch("/catalog/SK.02", { changes: { ...rules, complexity: 4 }, changeReason: "Bổ sung ngưỡng theo quy tắc mới" }));
    ok(await head.patch("/catalog/SK.01", { changes: { ...rules, complexity: 5 }, changeReason: "Bổ sung ngưỡng theo quy tắc mới" }));
    ok(await head.patch("/catalog/TAP.01", { changes: { autoAccept: true }, changeReason: "Cho phép tự nghiệm thu" }));
    expect(code(await head.post("/catalog/approve-bulk", { codes: ["SK.02"], effectiveMonth: "2028-01" }))).toBe("403 PERMISSION_DENIED");
    ok(await leader.post("/catalog/approve-bulk", { codes: ["SK.01", "SK.02", "TAP.01", "TAP.02", "NS.01", "LX.01", "LX.02", "BAV.03", "LET.01", "BEP.01", "HC03.01"], effectiveMonth: "2028-01" }));
    expect(ok(await head.get("/catalog/SK.02")).versions[0]).toMatchObject({ ruleset: "KPI7", approvalState: "APPROVED" });
    expect(code(await head.post("/tasks", body([hc1], { jobCode: "CT.01" })))).toBe("409 UNAPPROVED_JOB");
  });

  it("không nhân số lượng; hệ số khác 1 phải có ngưỡng được duyệt cho mã", async () => {
    expect(code(await head.post("/tasks", body([hc1], { unitQuantity: "5" })))).toBe("422 UNIT_NOT_ALLOWED");
    expect(code(await head.post("/tasks", body([hc1], { jobCode: "HC03.01", scaleFactor: "1.5", scaleReason: "Nhiều hồ sơ" })))).toBe("422 SCALE_THRESHOLD_NOT_APPROVED");
    expect(code(await head.post("/tasks", body([hc1], { scaleFactor: "3", scaleReason: "Rất nhiều" })))).toMatch(/^422 SCALE/);
  });
});

describe("Điểm và nghiệm thu", () => {
  let t70: Awaited<ReturnType<typeof give>>;

  it("UT-001/UT-002 D4 Q1,5 R70 = 8,4; D4 Q2 R70 = 11,2", async () => {
    t70 = await give([hc1], { scaleFactor: "1.5", scaleReason: "Tám phân đoạn" });
    const t2 = await give([hc1], { scaleFactor: "2", scaleReason: "Mười hai phân đoạn" });
    expect([t70.points(hc1), t2.points(hc1)]).toEqual([12, 16]);
    for (const [t, want] of [[t70, 8.4], [t2, 11.2]] as const) {
      await submit(hc1, t.asg(hc1));
      expect(Number(ok(await accept(t.asg(hc1), "0.7")).awardedPoints)).toBe(want);
    }
  });

  it("UT-003/UT-004 chia 50/50 đạt 5 và 3,5; tỷ lệ 60/40 được phép; tổng quá 100% bị chặn", async () => {
    const share = (a: string, b: string) => ({ jobCode: "SK.01", assignees: [{ employeeId: hc1.employeeId, allocationShare: a, isLead: true }, { employeeId: hc2.employeeId, allocationShare: b }] });
    const t = await give([], share("0.5", "0.5"));
    await submit(hc1, t.asg(hc1));
    await submit(hc2, t.asg(hc2));
    const got = [ok(await accept(t.asg(hc1), "1")), ok(await accept(t.asg(hc2), "0.7"))].map((r) => Number(r.awardedPoints));
    expect(got).toEqual([5, 3.5]);
    const uneven = await give([], share("0.6", "0.4"));
    expect([uneven.points(hc1), uneven.points(hc2)]).toEqual([6, 4]);
    ok(await head.del(`/tasks/${uneven.id}`, { kind: "ASSIGNMENT_ERROR", reason: "Chỉ kiểm tra chia điểm" }));
    expect(code(await head.post("/tasks", body([], share("0.6", "0.6"))))).toBe("422 INVALID_ALLOCATION");
  });

  it("UT-005 nghiệm thu lại 70→100: sổ điểm ghi chênh lệch, không cộng dồn", async () => {
    const t = await give([hc2], { jobCode: "SK.01" });
    const id = t.asg(hc2);
    await submit(hc2, id);
    ok(await accept(id, "0.7"));
    const ap = ok(await hc2.post("/appeals", { assignmentId: id, reason: "Đã bổ sung đầy đủ theo yêu cầu" }));
    ok(await leader.post(`/appeals/${ap.id}/decide`, { outcome: "DECIDED", newRate: "1", reason: "Chấp nhận bổ sung" }));
    expect(await ledgerOf(id)).toEqual([["ACCEPT", 7], ["CORRECT", 3]]);
    // Mở lại trừ đúng phần đã ghi; nghiệm thu lần nữa ghi đúng điểm mới
    ok(await leader.post(`/tasks/${t.id}/reopen`, { assignmentId: id, reason: "Phát hiện thiếu phụ lục" }));
    ok(await hc2.post(`/me/tasks/${id}/submit`, { completionNote: "Đã bổ sung phụ lục" }));
    ok(await accept(id, "0.5"));
    expect(await ledgerOf(id)).toEqual([["ACCEPT", 7], ["CORRECT", 3], ["REVERSE", -10], ["ACCEPT", 5]]);
  });

  it("tiêu chí trọng yếu không đạt thì không được chấm 100%", async () => {
    const t = await give([hc1]);
    const id = t.asg(hc1);
    await submit(hc1, id);
    expect(code(await accept(id, "1", { criteriaPassed: undefined }))).toBe("422 CRITERIA_REQUIRED");
    expect(code(await accept(id, "1", { criteriaPassed: [false, true] }))).toBe("422 CRITICAL_NOT_MET");
    expect(code(await accept(id, "0.6"))).toBe("422 ACCEPTANCE_RATE_INVALID");
    expect(code(await accept(id, "0.7", { comment: "" }))).toBe("422 REASON_REQUIRED");
    ok(await accept(id, "0.7", { criteriaPassed: [false, true] }));
    expect(ok(await head.get(`/tasks/${t.id}`)).reviews[0].criteriaResults[0]).toMatchObject({ critical: true, passed: false });
  });

  it("UT-006 đổi độ khó sau khi giao: việc cũ giữ nguyên quỹ điểm", async () => {
    ok(await head.patch("/catalog/SK.02", { changes: { complexity: 5 }, changeReason: "Đánh giá lại độ khó" }));
    ok(await leader.post("/catalog/SK.02/approve", { effectiveMonth: "2028-04" }));
    expect(Number(ok(await head.get(`/tasks/${t70.id}`)).totalPoints)).toBe(12);
    const next = ok(await head.post("/tasks/preview", body([hc1], { workWeekStart: "2028-04-03", startAt: at("2028-04-03", "08:00"), dueAt: at("2028-04-07") })));
    expect(Number(next.totalAssignedPoints)).toBe(10);
  });

  it("UT-048/UT-049 thử lại cùng khóa và hai người duyệt đồng thời chỉ tạo một kết quả, một bút toán", async () => {
    const t = await give([hc1]);
    const id = t.asg(hc1);
    await submit(hc1, id);
    const same = await Promise.all([accept(id, "1", {}, { "Idempotency-Key": "kpi7-a" }), accept(id, "1", {}, { "Idempotency-Key": "kpi7-b" }), accept(id, "1", {}, undefined, leader)]);
    expect(same.filter((r) => r.status === 200)).toHaveLength(1);
    const key = same[0]!.status === 200 ? "kpi7-a" : "kpi7-b";
    if (same[0]!.status === 200 || same[1]!.status === 200) expect((await accept(id, "1", {}, { "Idempotency-Key": key })).status).toBe(200);
    expect(await getDb().$count(taskReviews, eq(taskReviews.assignmentId, id))).toBe(1);
    expect(await ledgerOf(id)).toEqual([["ACCEPT", 8]]);
  });

  it("CSDL từ chối sửa hoặc xóa sổ điểm", async () => {
    for (const q of [sql`UPDATE task_score_ledger SET delta = 99`, sql`DELETE FROM task_score_ledger`]) await expect(getDb().execute(q)).rejects.toThrow();
  });
});

describe("Phân quyền", () => {
  it("UT-011/UT-012 nhân viên không xem KPI người khác; lịch nhóm không lộ điểm", async () => {
    expect((await hc2.get(`/monthly/previews?departmentId=${dept.HC}&month=${M}`)).status).toBe(403);
    const mine = JSON.stringify(ok(await hc2.get(`/me/kpi?month=${M}`)));
    expect(mine).not.toContain("K7-HC1");
    const board = ok(await hc2.get(`/week?weekStart=${W1}&employeeId=${hc1.employeeId}`));
    expect([...board.carryover, ...board.planned, ...board.adHoc].every((t: J) => t.assignments.every((a: J) => a.employeeId === hc2.employeeId))).toBe(true);
    ok(await head.post("/shifts", { departmentId: dept.HC, employeeId: hc1.employeeId, name: "Ca hành chính", site: "Văn phòng", startAt: at("2028-03-06", "08:00"), endAt: at("2028-03-06", "17:00") }));
    const peer = JSON.stringify(ok(await hc2.get("/shifts?from=2028-03-06")).items);
    expect(peer).toContain("Nhân viên K7-HC1");
    expect(peer).not.toMatch(/points|kpi|target|grade/i);
  });

  it("UT-014 IT không duyệt, không xem điểm; vẫn quản trị được hồ sơ và danh mục dự thảo", async () => {
    const t = await give([hc1]);
    await submit(hc1, t.asg(hc1));
    expect((await accept(t.asg(hc1), "1", {}, undefined, it_)).status).toBe(403);
    ok(await accept(t.asg(hc1), "1"));
    for (const u of [`/monthly/previews?departmentId=${dept.HC}&month=${M}`, "/monthly/overview", "/monthly/reports", "/kpi/targets", "/kpi/policies", "/reviews/queue", "/official-reports", "/workload"]) expect((await it_.get(u)).status, u).toBe(403);
    for (const [u, b] of [["/catalog/CT.01/approve", { effectiveMonth: "2028-05" }], ["/kpi/targets/decide-bulk", { ids: [dept.HC], approve: true }], ["/admin/settings/auto_accept_hours/decide", { approve: true }]] as const) expect((await it_.post(u, b)).status, u).toBe(403);
    expect((await it_.get(`/tasks/${t.id}`)).status).toBe(404);
    expect(ok(await it_.get("/employees")).total).toBeGreaterThan(9);
    const audits = ok(await it_.get("/audit-events?pageSize=100")).items.map((x: J) => x.entityType);
    expect(audits).not.toContain("review");
    expect(audits).not.toContain("target");
  });

  it("UT-016 không tải minh chứng lên việc của người khác", async () => {
    const t = await give([hc1]);
    expect(code(await hc2.post("/evidence/upload-intent", { assignmentId: t.asg(hc1), fileName: "gia-mao.pdf", byteSize: 10 }))).toBe("404 NOT_FOUND");
    ok(await head.del(`/tasks/${t.id}`, { kind: "ASSIGNMENT_ERROR", reason: "Chỉ kiểm tra quyền" }));
  });

  it("trưởng phòng quản lý đủ 7 nhóm, tự động gồm cả nhóm mới", async () => {
    expect(ok(await head.get("/auth/me")).scopes.map((s: J) => s.code).sort()).toEqual(["BEP", "BV", "HC", "LT", "LX", "NS", "TV"]);
    const d = ok(await head.get(`/dashboard/summary?month=${M}`)).management.departments;
    expect(d).toHaveLength(7);
  });
});

describe("Tuần ba khu vực, đề xuất, điều phối", () => {
  let carry: Awaited<ReturnType<typeof give>>;

  it("UT-017 việc kéo dài hiện ở khu vực chuyển tiếp tuần sau, cùng mã việc, chỉ một lần điểm", async () => {
    carry = await give([ns1], { departmentCode: "NS", jobCode: "NS.01", dueAt: at("2028-03-17"), title: "Tuyển hai vị trí" });
    const w1 = ok(await ns1.get(`/week?weekStart=${W1}`));
    const w2 = ok(await ns1.get(`/week?weekStart=${W2}`));
    expect(w1.adHoc.map((t: J) => t.id)).toContain(carry.id);
    expect(w2.carryover.map((t: J) => t.id)).toEqual([carry.id]);
    await submit(ns1, carry.asg(ns1));
    ok(await accept(carry.asg(ns1), "1"));
    const p = row(await preview("NS"), ns1);
    expect([p.taskCount, Number(p.assignedPoints), Number(p.awardedPoints)]).toEqual([1, 4, 4]);
  });

  it("UT-018 nhân viên NS đề xuất: chưa duyệt thì không có việc; trưởng phòng duyệt; nhóm định kỳ không dùng đề xuất", async () => {
    const p = { weekStart: W2, jobCode: "NS.01", title: "Chuẩn hóa yêu cầu tuyển lái xe", expectedOutput: "Phiếu yêu cầu đủ xác nhận", dueDate: "2028-03-17", scopeKey: "Vị trí lái xe" };
    const before = ok(await ns1.get(`/me/tasks?weekStart=${W2}`)).total;
    const r = ok(await ns1.post("/proposals", p));
    expect(ok(await ns1.get(`/me/tasks?weekStart=${W2}`)).total).toBe(before);
    expect((await ns1.post(`/proposals/${r.id}/decide`, { approve: true })).status).toBe(403);
    const d = ok(await head.post(`/proposals/${r.id}/decide`, { approve: true, note: "Đồng ý" }));
    expect(d.published).toBe(false);
    const draft = ok(await head.get(`/tasks/${d.taskId}`));
    expect([draft.publishState, Number(draft.totalPoints)]).toEqual(["DRAFT", 4]);
    ok(await head.post(`/work-plans/${draft.workPlanId}/publish`));
    expect(ok(await ns1.get(`/week?weekStart=${W2}`)).planned.map((t: J) => t.id)).toEqual([d.taskId]);
    const no = ok(await ns1.post("/proposals", { ...p, title: "Việc không cần thiết", scopeKey: "Khác" }));
    expect(code(await head.post(`/proposals/${no.id}/decide`, { approve: false }))).toBe("422 REASON_REQUIRED");
    ok(await head.post(`/proposals/${no.id}/decide`, { approve: false, note: "Trùng với việc đã giao" }));
    // Từ khi có lịch việc lặp lại, mọi nhóm đều được tự đề xuất việc phát sinh
    expect(ok(await tv1.post("/proposals", { ...p, jobCode: "TAP.01", title: "Lau kính sảnh sau sự kiện" })).status).toBe("SUBMITTED");
    expect(ok(await hc1.get("/proposals")).items).toHaveLength(0);
  });

  it("đề xuất có giờ bắt đầu/kết thúc: việc được duyệt giữ đúng giờ; kết thúc trước bắt đầu bị chặn", async () => {
    const p = { weekStart: W2, jobCode: "NS.01", title: "Họp rà soát hồ sơ tuyển dụng", expectedOutput: "Biên bản họp", startDate: W2, startTime: "09:30", dueDate: W2, dueTime: "11:00", scopeKey: "Họp rà soát" };
    expect(code(await ns1.post("/proposals", { ...p, dueTime: "09:00" }))).toBe("422 INVALID_DATES");
    expect(code(await ns1.post("/proposals", { ...p, dueTime: "9h" }))).toBe("400 INVALID_INPUT");
    const r = ok(await ns1.post("/proposals", p));
    const d = ok(await head.post(`/proposals/${r.id}/decide`, { approve: true, note: "Đồng ý" }));
    const t = ok(await head.get(`/tasks/${d.taskId}`));
    expect([new Date(t.startAt).toISOString(), new Date(t.dueAt).toISOString()]).toEqual([new Date(`${W2}T09:30:00+07:00`).toISOString(), new Date(`${W2}T11:00:00+07:00`).toISOString()]);
  });

  it("HC03.05 Trực thay lễ tân: mã bổ sung theo quyết định chủ doanh nghiệp, độ phức tạp 1, dùng chính thức ngay", async () => {
    const hcJobs = ok(await head.get("/catalog?departmentCode=HC&month=2028-03")).items as J[];
    const j = hcJobs.find((x) => x.code === "HC03.05")!;
    expect([j.name, j.complexity, j.officialEnabled, j.ruleset]).toEqual(["Trực thay lễ tân", 1, true, "KPI7"]);
  });

  it("trực thay lễ tân theo giờ thực tế vẫn làm thêm việc trùng giờ; nhiều lượt trong tuần; chỉ chặn trùng hẳn trong cùng ngày", async () => {
    // Tuần riêng ở tháng khác để không ảnh hưởng số liệu tháng của các kịch bản sau
    const wk = addDays(W2, 84), d1 = wk, d2 = addDays(wk, 1);
    const duty = (day: string) => ({ departmentCode: "HC", workWeekStart: wk, jobCode: "HC03.05", title: "Trực thay lễ tân", expectedOutput: "Sổ trực", startAt: at(day, "13:15"), dueAt: at(day, "16:40"), scaleFactor: "1", assignees: [{ employeeId: hc2.employeeId }], adHocReason: "Lễ tân nghỉ đột xuất" });
    const a = ok(await head.post("/tasks", duty(d1)));
    ok(await head.post("/tasks", duty(d2)));
    // Lượt trực thứ hai cùng ngày, giờ khác
    ok(await head.post("/tasks", { ...duty(d1), startAt: at(d1, "07:30"), dueAt: at(d1, "08:30") }));
    expect(code(await head.post("/tasks", duty(d1)))).toBe("409 DUPLICATE_SHIFT_ASSIGNMENT");
    // Việc khác cùng ngày, trùng khung giờ trực
    ok(await head.post("/tasks", { ...duty(d1), jobCode: "SK.02", title: "Soạn kịch bản họp", expectedOutput: "Kịch bản", startAt: at(d1, "14:00"), dueAt: at(d1, "15:00") }));
    ok(await head.post("/tasks", { ...duty(d1), jobCode: "SK.02", title: "Soạn kịch bản sự kiện", expectedOutput: "Kịch bản", startAt: at(d1, "09:00"), dueAt: at(d1, "11:00") }));
    const t = ok(await head.get(`/tasks/${a.id}`));
    expect(Number(t.totalPoints)).toBe(2);
  });

  it("UT-040 việc khẩn: cùng một quyết định đổi hạn và ưu tiên việc khác, lưu trước/sau, có xác nhận", async () => {
    const other = await give([ns1], { departmentCode: "NS", jobCode: "NS.01", workWeekStart: W2, startAt: at(W2, "08:00"), dueAt: at("2028-03-15"), title: "Rà soát hồ sơ" });
    const urgent = await give([ns1], { departmentCode: "NS", jobCode: "NS.01", workWeekStart: W2, startAt: at(W2, "08:00"), dueAt: at("2028-03-14"), priority: "URGENT", title: "Hồ sơ khẩn" });
    const input = { reason: "Ưu tiên hồ sơ khẩn theo yêu cầu", impacts: [{ taskId: other.id, dueAt: at("2028-03-17"), priority: "LOW" }] };
    expect((await ns1.post(`/tasks/${urgent.id}/impact-decisions`, input)).status).toBe(403);
    expect(code(await head.post(`/tasks/${other.id}/impact-decisions`, { ...input, impacts: [{ taskId: urgent.id, priority: "LOW" }] }))).toBe("409 NOT_URGENT");
    ok(await head.post(`/tasks/${urgent.id}/impact-decisions`, input));
    const d = ok(await head.get(`/tasks/${other.id}`));
    expect(d.decisions).toHaveLength(2);
    expect(new Set(d.decisions.map((x: J) => x.batchId)).size).toBe(1);
    expect(d.decisions.find((x: J) => x.decisionType === "DEADLINE")).toMatchObject({ urgentTaskId: urgent.id, oldData: { dueAt: at("2028-03-15") }, newData: { dueAt: at("2028-03-17") } });
    expect(d.decisions.find((x: J) => x.decisionType === "PRIORITY")).toMatchObject({ oldData: { priority: "NORMAL" }, newData: { priority: "LOW" } });
    for (const t of [other, urgent]) {
      await submit(ns1, t.asg(ns1));
      ok(await accept(t.asg(ns1), "1"));
    }
  });

  it("UT-047 thông báo khẩn: đã gửi, đã đọc, đã xác nhận là ba trạng thái riêng", async () => {
    const n = ok(await ns1.get("/notifications")).items.find((x: J) => x.requiresConfirm);
    expect([!!n.createdAt, n.readAt, n.confirmedAt, n.priority]).toEqual([true, null, null, "URGENT"]);
    ok(await ns1.post("/notifications/read", { ids: [n.id] }));
    const read = ok(await ns1.get("/notifications")).items.find((x: J) => x.id === n.id);
    expect([!!read.readAt, read.confirmedAt]).toEqual([true, null]);
    expect((await hc1.post("/notifications/confirm", { id: n.id })).status).toBe(404);
    ok(await ns1.post("/notifications/confirm", { id: n.id }));
    expect(ok(await ns1.get("/notifications")).items.find((x: J) => x.id === n.id).confirmedAt).toBeTruthy();
  });

  it("UT-041 báo quá tải: trưởng phòng xem danh sách việc và quyết định; chuyển giao giữ nguyên quỹ điểm", async () => {
    const t = await give([hc1], { workWeekStart: W2, startAt: at(W2, "08:00"), dueAt: at("2028-03-17"), title: "Việc sẽ chuyển giao" });
    const o = ok(await hc1.post("/overload-requests", { weekStart: W2, reason: "Ba việc cùng hạn thứ Sáu" }));
    expect(code(await hc1.post("/overload-requests", { weekStart: W2, reason: "Báo lại lần nữa" }))).toBe("409 OVERLOAD_EXISTS");
    const w = ok(await head.get(`/workload?weekStart=${W2}&departmentId=${dept.HC}`)).items.find((x: J) => x.id === hc1.employeeId);
    expect(w.overload).toHaveLength(1);
    expect(w.openTasks.map((x: J) => x.id)).toContain(t.id);
    ok(await head.post(`/tasks/${t.id}/reassign`, { assignmentId: t.asg(hc1), employeeId: hc2.employeeId, reason: "Giảm tải cho người báo quá tải" }));
    const d = ok(await head.get(`/tasks/${t.id}`));
    expect([d.assignments[0].employeeId, Number(d.assignments[0].assignedPoints)]).toEqual([hc2.employeeId, 8]);
    expect(d.decisions[0]).toMatchObject({ decisionType: "REASSIGN", oldData: { employeeId: hc1.employeeId }, newData: { employeeId: hc2.employeeId } });
    expect((await hc1.get(`/tasks/${t.id}`)).status).toBe(404);
    ok(await head.post(`/overload-requests/${o.id}/decide`, { resolved: true, note: "Đã chuyển một việc" }));
    await submit(hc2, t.asg(hc1));
    ok(await accept(t.asg(hc1), "1"));
  });

  it("việc liên nhóm: điểm về cá nhân người làm, không nhân đôi quỹ", async () => {
    const t = await give([hc2, lt1], { title: "Đón đoàn khách" });
    expect([t.points(hc2), t.points(lt1)]).toEqual([4, 4]);
    for (const w of [hc2, lt1]) {
      await submit(w, t.asg(w));
      ok(await accept(t.asg(w), "1"));
    }
    expect(Number(row(await preview("LT"), lt1).awardedPoints)).toBe(4);
  });
});

describe("Việc định kỳ và tự nghiệm thu", () => {
  const template = async (who: Actor, scopeKey: string, jobCode = "TAP.01") => ok(await head.post("/work-templates", { departmentId: dept.TV, jobCode, title: `Vệ sinh ${scopeKey}`, expectedOutput: "Khu vực sạch theo tiêu chuẩn", scopeKey, startWeekday: 1, dueWeekday: 5, assigneeIds: [who.employeeId] }));

  it("UT-019 tự sinh nháp tuần sau, chạy lại không trùng, trưởng phòng duyệt mới giao", async () => {
    await template(tv1, "Tầng 1");
    expect(await recurringDrafts("2028-03-11")).toHaveProperty("skipped");
    await setting("recurring_draft_enabled", true);
    expect(await recurringDrafts("2028-03-08")).toEqual({ skipped: "Chỉ chạy từ thứ Bảy." });
    const tv = (r: J) => r.result.find((x: J) => x.department === "Tạp vụ");
    const r1: J = await recurringDrafts("2028-03-11");
    expect([r1.weekStart, tv(r1).created]).toEqual([W2, 1]);
    expect(tv(await recurringDrafts("2028-03-11"))).toMatchObject({ created: 0, alreadyExists: 1 });
    expect(ok(await tv1.get(`/week?weekStart=${W2}`)).planned).toHaveLength(0);
    const plan = ok(await head.get(`/work-plans?departmentId=${dept.TV}`)).items.find((p: J) => p.weekStart === W2);
    // Lọc theo tuần: chỉ trả kế hoạch của đúng tuần đó
    expect(ok(await head.get(`/work-plans?departmentId=${dept.TV}&weekStart=${W2}`)).items.map((p: J) => p.id)).toEqual([plan.id]);
    expect(ok(await head.get(`/work-plans?departmentId=${dept.TV}&weekStart=${W1}`)).items.every((p: J) => p.weekStart === W1)).toBe(true);
    expect((await head.get(`/work-plans?weekStart=2028-03-14`)).status).toBe(400);
    ok(await head.post(`/work-plans/${plan.id}/publish`));
    expect(ok(await tv1.get(`/week?weekStart=${W2}`)).planned).toHaveLength(1);
    const log = ok(await leader.get("/audit-events?entity=work_plan&action=GENERATE")).items;
    expect(log.length).toBeGreaterThan(0);
  });

  it("UT-020/021/022 tích checklist không có điểm; tự nghiệm thu có nhãn riêng; có lỗi ghi nhận thì không tự nghiệm thu", async () => {
    // Đưa việc về quá khứ trong tháng hiện tại để kiểm tra điều kiện thời gian thật
    const week = addDays(weekStartOf(vnDate()), -14);
    const month = addDays(week, 4).slice(0, 7);
    const mk = async (scopeKey: string) => {
      const t = ok(await head.post("/tasks", { ...body([tv1], { departmentCode: "TV", jobCode: "TAP.01", workWeekStart: "2028-03-20", startAt: at("2028-03-20", "08:00"), dueAt: at("2028-03-24"), scopeKey, title: `Vệ sinh ${scopeKey}` }) }));
      const tpl = await template(tv1, `Mẫu ${scopeKey}`);
      const id = ok(await head.get(`/tasks/${t.id}`)).assignments[0].id as string;
      await submit(tv1, id);
      await getDb().update(workPackages).set({ templateId: tpl.id, workWeekStart: week, startAt: fromVn(week, "08:00"), dueAt: fromVn(addDays(week, 4), "17:00") }).where(eq(workPackages.id, t.id));
      await getDb().update(taskAssignments).set({ submittedAt: fromVn(addDays(week, 4), "15:00") }).where(eq(taskAssignments.id, id));
      return { taskId: t.id as string, id };
    };
    expect(month).toMatch(/^\d{4}-\d{2}$/);
    const [clean, dirty, late] = [await mk("Tầng 2"), await mk("Tầng 3"), await mk("Tầng 4")];
    await getDb().update(taskAssignments).set({ submittedAt: fromVn(addDays(week, 5), "09:00") }).where(eq(taskAssignments.id, late.id));
    ok(await head.post("/quality/findings", { departmentId: dept.TV, workPackageId: dirty.taskId, responsibleId: tv1.employeeId, description: "Sàn còn bẩn khi kiểm tra", severity: "MAJOR" }));
    // Nộp kết quả và tích đủ checklist vẫn chưa có điểm
    expect(await ledgerOf(clean.id)).toEqual([]);
    expect(await autoAccept()).toHaveProperty("skipped");
    await setting("auto_accept_hours", 24);
    expect(await autoAccept()).toMatchObject({ accepted: 1 });
    expect(await autoAccept()).toMatchObject({ accepted: 0 });
    const [r] = await getDb().select().from(taskReviews).where(eq(taskReviews.assignmentId, clean.id));
    expect(r).toMatchObject({ mode: "AUTO_NO_EXCEPTION", reviewedBy: null });
    expect(await ledgerOf(clean.id)).toEqual([["ACCEPT", 6]]);
    expect(await ledgerOf(dirty.id)).toEqual([]);
    expect(await ledgerOf(late.id)).toEqual([]);
    expect(ok(await tv1.get(`/tasks/${clean.taskId}`)).reviews[0].reviewer).toBe("Tự động nghiệm thu – không ghi nhận ngoại lệ");
    ok(await accept(dirty.id, "0.5", { criteriaPassed: null }));
    ok(await accept(late.id, "0.7", { criteriaPassed: null }));
    expect(await runJobs()).toHaveProperty("vehicleAlerts");
  });

  it("tự hoàn thành cuối ngày: chỉ nhóm được bật, chỉ việc chưa nộp; trưởng phòng kiểm tra ngẫu nhiên và hạ mức", async () => {
    // Chỉ quản trị hệ thống bật/tắt chế độ cho nhóm
    expect((await head.patch(`/departments/${dept.TV}`, { autoCompleteDaily: true })).status).toBe(403);
    ok(await it_.patch(`/departments/${dept.TV}`, { autoCompleteDaily: true }));
    const since = ok(await head.get("/departments")).items.find((d: J) => d.id === dept.TV).autoCompleteSince;
    expect(since).toBeTruthy();
    ok(await it_.patch(`/departments/${dept.TV}`, { autoCompleteDaily: true }));
    expect(ok(await head.get("/departments")).items.find((d: J) => d.id === dept.TV).autoCompleteSince).toBe(since);

    const today = vnDate();
    const day = addDays(today, -2);
    const mk = async (dep: "TV" | "HC", scopeKey: string, due = day, jobCode = dep === "TV" ? "TAP.02" : "SK.02") => {
      const t = ok(await head.post("/tasks", body([dep === "TV" ? tv1 : hc1], { departmentCode: dep, jobCode, workWeekStart: "2028-03-20", startAt: at("2028-03-20", "08:00"), dueAt: at("2028-03-24"), scopeKey, title: `Ca ${scopeKey}` })));
      await getDb().update(workPackages).set({ workWeekStart: weekStartOf(due), startAt: fromVn(due, "06:00"), dueAt: fromVn(due, "17:00") }).where(eq(workPackages.id, t.id));
      return { taskId: t.id as string, id: ok(await head.get(`/tasks/${t.id}`)).assignments[0].id as string };
    };
    const idle = await mk("TV", "Sảnh A");
    const doing = await mk("TV", "Sảnh B");
    ok(await tv1.post(`/me/tasks/${doing.id}/progress`, { status: "DANG_THUC_HIEN", percent: 60 }));
    const sent = await mk("TV", "Sảnh C");
    await submit(tv1, sent.id);
    const proof = await mk("TV", "Sảnh D");
    await getDb().update(workPackages).set({ evidenceRequired: true }).where(eq(workPackages.id, proof.taskId));
    const future = await mk("TV", "Sảnh E", addDays(today, 1));
    const old = await mk("TV", "Sảnh F", addDays(today, -40));
    const other = await mk("HC", "Hồ sơ G");
    // Mốc bật ở sau việc cũ: việc tồn trước khi bật không bị đụng
    await getDb().update(departments).set({ autoCompleteSince: fromVn(addDays(today, -10)) }).where(eq(departments.id, dept.TV!));

    const before = await ledgerOf(sent.id);
    expect(await autoCompleteDaily()).toMatchObject({ completed: 2 });
    expect(await autoCompleteDaily()).toMatchObject({ completed: 0 });
    for (const x of [idle, doing]) {
      const [a] = await getDb().select().from(taskAssignments).where(eq(taskAssignments.id, x.id));
      expect(a).toMatchObject({ progressStatus: "DA_NGHIEM_THU", progressPercent: 100 });
      const [r] = await getDb().select().from(taskReviews).where(eq(taskReviews.id, a!.currentReviewId!));
      expect(r).toMatchObject({ mode: "AUTO_DAILY", reviewedBy: null, acceptanceRate: "1.0000" });
    }
    const pts = (await ledgerOf(idle.id))[0]![1] as number;
    expect(pts).toBeGreaterThan(0);
    expect(await ledgerOf(sent.id)).toEqual(before);
    for (const x of [sent, proof, future, old, other]) {
      const [a] = await getDb().select().from(taskAssignments).where(eq(taskAssignments.id, x.id));
      expect(a!.progressStatus).not.toBe("DA_NGHIEM_THU");
    }
    expect(ok(await tv1.get(`/tasks/${idle.taskId}`)).reviews[0].reviewer).toBe(AUTO_DAILY_LABEL);

    // Danh sách kiểm tra ngẫu nhiên: chỉ người quản lý
    expect((await tv1.get(`/reviews/spot-check?departmentId=${dept.TV}`)).status).toBe(403);
    const pending = ok(await head.get(`/reviews/spot-check?departmentId=${dept.TV}&from=${day}&to=${day}`)).items as J[];
    expect(pending.map((i) => i.assignment.id).sort()).toEqual([idle.id, doing.id].sort());

    expect(code(await head.post(`/reviews/${idle.id}/spot-check`, { acceptanceRate: "0.5" }))).toBe("422 REASON_REQUIRED");
    expect(code(await tv1.post(`/reviews/${idle.id}/spot-check`, { acceptanceRate: "1" }))).toBe("403 PERMISSION_DENIED");
    ok(await head.post(`/reviews/${idle.id}/spot-check`, { acceptanceRate: "0.5", comment: "Sảnh còn bụi, thùng rác chưa thay" }));
    expect(await ledgerOf(idle.id)).toEqual([["ACCEPT", pts], ["CORRECT", -pts / 2]]);
    expect(code(await head.post(`/reviews/${idle.id}/spot-check`, { acceptanceRate: "0", comment: "Kiểm tra lần hai" }))).toBe("409 INVALID_TRANSITION");
    // Xác nhận đạt: không sinh chênh lệch điểm
    ok(await head.post(`/reviews/${doing.id}/spot-check`, { acceptanceRate: "1" }));
    expect(await ledgerOf(doing.id)).toEqual([["ACCEPT", pts]]);
    // Việc nghiệm thu thông thường không đi qua kiểm tra ngẫu nhiên
    ok(await accept(sent.id, "1", { criteriaPassed: null }));
    expect(code(await head.post(`/reviews/${sent.id}/spot-check`, { acceptanceRate: "0.5", comment: "Không phải việc tự hoàn thành" }))).toBe("409 INVALID_TRANSITION");

    expect(ok(await head.get(`/reviews/spot-check?departmentId=${dept.TV}&from=${day}&to=${day}`)).items).toHaveLength(0);
    const checked = ok(await head.get(`/reviews/spot-check?departmentId=${dept.TV}&from=${day}&to=${day}&checked=1`)).items as J[];
    expect(checked.map((i) => i.assignment.id).sort()).toEqual([idle.id, doing.id].sort());
    expect(ok(await leader.get("/audit-events?entity=review&action=SPOT_CHECK")).items.length).toBeGreaterThanOrEqual(2);

    // Tắt chế độ: không tự hoàn thành nữa
    ok(await it_.patch(`/departments/${dept.TV}`, { autoCompleteDaily: false }));
    expect(ok(await head.get("/departments")).items.find((d: J) => d.id === dept.TV).autoCompleteSince).toBeNull();
    const after = await mk("TV", "Sảnh H");
    expect(await autoCompleteDaily()).toMatchObject({ completed: 0 });
    ok(await head.del(`/tasks/${after.taskId}`, { kind: "ASSIGNMENT_ERROR", reason: "Dọn dữ liệu kiểm thử" }));
    for (const x of [proof, future, old, other]) ok(await head.del(`/tasks/${x.taskId}`, { kind: "ASSIGNMENT_ERROR", reason: "Dọn dữ liệu kiểm thử" }));
  });

  it("kiểm tra chất lượng: người được ủy quyền ghi nhận, không sửa được điểm, người vi phạm khắc phục, trưởng phòng xác nhận", async () => {
    const i = ok(await head.post("/quality/inspections", { departmentId: dept.TV, area: "Khu vệ sinh tầng 1", checklist: ["Sàn khô sạch", "Đủ vật tư"], inspectorId: hc1.employeeId, plannedDate: "2028-03-15" }));
    const done = { results: [{ text: "Sàn khô sạch", passed: false }, { text: "Đủ vật tư", passed: true }], findings: [{ responsibleId: tv1.employeeId, description: "Sàn ướt, thiếu biển cảnh báo", severity: "MINOR" }] };
    expect((await hc2.post(`/quality/inspections/${i.id}/complete`, done)).status).toBe(404);
    expect(code(await head.post(`/quality/inspections/${i.id}/complete`, done))).toBe("403 NOT_INSPECTOR");
    expect(code(await hc1.post(`/quality/inspections/${i.id}/complete`, { results: [] }))).toBe("422 CHECKLIST_INCOMPLETE");
    ok(await hc1.post(`/quality/inspections/${i.id}/complete`, done));
    const [f] = await getDb().select().from(qualityFindings).where(eq(qualityFindings.inspectionId, i.id));
    expect((await hc1.post(`/quality/findings/${f!.id}/act`, { action: "CLOSE", note: "Tự đóng lỗi" })).status).toBe(404);
    ok(await tv1.post(`/quality/findings/${f!.id}/act`, { action: "REMEDIATE", note: "Đã lau khô, đặt biển báo", rootCause: "Thiếu biển báo dự phòng" }));
    expect(code(await tv1.post(`/quality/findings/${f!.id}/act`, { action: "CLOSE", note: "Tự xác nhận xong" }))).toBe("403 SELF_DECISION_DENIED");
    ok(await head.post(`/quality/findings/${f!.id}/act`, { action: "CLOSE", note: "Đã kiểm tra lại, đạt" }));
  });
});

describe("Lịch ca và bàn giao", () => {
  const today = vnDate();
  const mkShift = async (who: Actor, day: string, from: string, to: string, over: J = {}) =>
    ok(await head.post("/shifts", { departmentId: dept.BV, employeeId: who.employeeId, name: `Ca ${from}`, site: "Cổng chính", startAt: at(day, from), endAt: at(day, to), checklist: ["Sổ trực", "Chìa khóa"], ...over })).ids[0] as string;
  let a: string, b: string;

  it("chặn trùng ca, kể cả khi ghi thẳng vào CSDL", async () => {
    a = await mkShift(bv1, addDays(today, -1), "06:00", "14:00");
    b = await mkShift(bv2, addDays(today, -1), "14:00", "22:00");
    expect(code(await head.post("/shifts", { departmentId: dept.BV, employeeId: bv1.employeeId, name: "Ca chồng", site: "Cổng phụ", startAt: at(addDays(today, -1), "13:00"), endAt: at(addDays(today, -1), "15:00") }))).toBe("409 SHIFT_OVERLAP");
    await expect(getDb().insert(shifts).values({ departmentId: dept.BV!, employeeId: bv1.employeeId!, name: "Chồng", site: "X", startAt: fromVn(addDays(today, -1), "13:00"), endAt: fromVn(addDays(today, -1), "15:00"), createdBy: head.userId })).rejects.toThrow();
    expect((await bv1.post("/shifts", {})).status).toBe(403);
  });

  it("UT-029/UT-030 bàn giao cần hai người tự xác nhận; không ký thay; không sửa được chữ ký", async () => {
    const full = { toShiftId: b, checklist: [{ text: "Sổ trực", ok: true }, { text: "Chìa khóa", ok: false }], exceptions: "Thiếu một chìa khóa kho" };
    expect(code(await bv2.post(`/shifts/${a}/handover`, full))).toBe("403 NOT_SHIFT_OWNER");
    expect(code(await head.post(`/shifts/${a}/handover`, full))).toBe("403 NOT_SHIFT_OWNER");
    expect(code(await bv1.post(`/shifts/${a}/handover`, { ...full, checklist: [{ text: "Sổ trực", ok: true }] }))).toBe("422 CHECKLIST_INCOMPLETE");
    expect(code(await bv1.post(`/shifts/${a}/handover`, { ...full, exceptions: null }))).toBe("422 REASON_REQUIRED");
    const h = ok(await bv1.post(`/shifts/${a}/handover`, full));
    const half = ok(await bv1.get(`/shifts/${a}`)).handovers[0];
    expect([!!half.outgoingAt, half.incomingAt]).toEqual([true, null]);
    expect(code(await bv1.post(`/handovers/${h.id}/receive`, { agree: true }))).toBe("403 NOT_SHIFT_OWNER");
    expect(code(await head.post(`/handovers/${h.id}/receive`, { agree: true }))).toBe("403 NOT_SHIFT_OWNER");
    ok(await bv2.post(`/handovers/${h.id}/receive`, { agree: true, note: "Đã nhận, thiếu chìa khóa như ghi" }));
    const both = ok(await head.get(`/shifts/${b}`)).handovers[0];
    expect([both.outgoingName, both.incomingName]).toEqual(["Nhân viên K7-BV1", "Nhân viên K7-BV2"]);
    expect(code(await bv2.post(`/handovers/${h.id}/receive`, { agree: true }))).toBe("409 ALREADY_CONFIRMED");
    await expect(getDb().execute(sql`UPDATE shift_handovers SET incoming_at = now() WHERE id = ${h.id}`)).rejects.toThrow();
    ok(await head.post(`/handovers/${h.id}/resolve`, { resolution: "Đã làm lại chìa khóa" }));
    expect((await tv1.get(`/shifts/${a}`)).status).toBe(404);
  });

  it("UT-031 đổi ca giữ lại phân công cũ và ghi lý do; phiên bản cũ bị từ chối", async () => {
    const s = await mkShift(bv1, addDays(today, 3), "06:00", "14:00");
    expect((await head.post(`/shifts/${s}/change`, { employeeId: bv2.employeeId, reason: "", expectedVersion: 1 })).status).toBe(400);
    ok(await head.post(`/shifts/${s}/change`, { employeeId: bv2.employeeId, reason: "Người trực xin nghỉ", expectedVersion: 1 }));
    expect(code(await head.post(`/shifts/${s}/change`, { cancel: true, reason: "Hủy theo bản cũ", expectedVersion: 1 }))).toBe("409 STALE_VERSION");
    const d = ok(await head.get(`/shifts/${s}`));
    expect(d.employeeId).toBe(bv2.employeeId);
    expect(d.changes[0]).toMatchObject({ reason: "Người trực xin nghỉ", oldData: { employeeId: bv1.employeeId }, newData: { employeeId: bv2.employeeId } });
  });

  it("nhật ký và sự cố: chỉ người trực ghi, trưởng phòng nhận cảnh báo; không sinh việc hay điểm", async () => {
    const before = await getDb().$count(workPackages);
    expect((await tv1.post(`/shifts/${b}/logs`, { kind: "NOTE", content: "Không liên quan" })).status).toBe(404);
    const l = ok(await bv2.post(`/shifts/${b}/logs`, { kind: "INCIDENT", severity: "CRITICAL", content: "Phát hiện khói tại kho" }));
    const n = ok(await head.get("/notifications")).items.find((x: J) => x.type === "SHIFT_INCIDENT");
    expect([n.priority, n.requiresConfirm]).toEqual(["URGENT", true]);
    ok(await head.post("/notifications/confirm", { id: n.id }));
    expect(ok(await head.get(`/shifts/${b}`)).logs[0].resolvedAt).toBeNull();
    ok(await head.post(`/shift-logs/${l.id}/resolve`, { resolution: "Đã dập và báo kỹ thuật kiểm tra" }));
    expect(await getDb().$count(workPackages)).toBe(before);
  });
});

describe("Xe và chuyến đi", () => {
  const today = vnDate();
  const items = SAFETY_ITEMS.map((x) => ({ text: x.text, ok: true }));
  let car: string, expired: string;
  const req = async (day: string, from: string, to: string, over: J = {}) => ok(await hc1.post("/vehicle-bookings", { vehicleId: car, purpose: "Đi làm việc với đối tác", destination: "Khu công nghiệp", startAt: at(day, from), endAt: at(day, to), ...over })).id as string;
  const approve = (id: string, over: J = {}) => head.post(`/vehicle-bookings/${id}/decide`, { approve: true, driverId: lx1.employeeId, ...over });

  it("UT-025 hai lịch cùng xe giao nhau: chặn ở ứng dụng và ở CSDL", async () => {
    const docs = { inspectionUntil: "2029-12-31", insuranceUntil: "2029-12-31" };
    car = ok(await head.post("/vehicles", { plate: "30A-700.01", name: "Xe 7 chỗ", seats: 7, odometer: 1000, ...docs })).id;
    expired = ok(await head.post("/vehicles", { plate: "30A-700.02", name: "Xe 5 chỗ", seats: 5, inspectionUntil: addDays(today, -1), insuranceUntil: addDays(today, 100) })).id;
    const [x, y] = [await req(addDays(today, 5), "08:00", "10:00"), await req(addDays(today, 5), "09:00", "11:00")];
    const both = await Promise.all([approve(x), approve(y, { driverId: lx2.employeeId })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(code(both.find((r) => r.status === 409)!)).toMatch(/409 (VEHICLE_OVERLAP|DUPLICATE|OVERLAP)/);
    expect(code(await hc1.post("/vehicle-bookings", { vehicleId: car, purpose: "Chuyến trùng giờ", destination: "Nơi khác", startAt: at(addDays(today, 5), "08:30"), endAt: at(addDays(today, 5), "09:30") }))).toBe("409 VEHICLE_OVERLAP");
    await expect(getDb().insert(vehicleBookings).values({ vehicleId: car, driverId: lx2.employeeId!, requestedBy: head.userId, purpose: "x", destination: "y", startAt: fromVn(addDays(today, 5), "08:00"), endAt: fromVn(addDays(today, 5), "11:00"), status: "APPROVED" })).rejects.toThrow();
    const peer = ok(await tv1.get(`/vehicle-bookings?from=${addDays(today, 5)}&to=${addDays(today, 5)}`)).items;
    expect(peer).toHaveLength(1);
    expect(peer[0].detail).toBeNull();
  });

  it("UT-027 lịch sát nhau dưới thời gian đệm: trưởng phòng phải ghi lý do", async () => {
    await setting("vehicle_buffer_minutes", 30);
    const day = addDays(today, 6);
    ok(await approve(await req(day, "08:00", "10:00")));
    const near = await req(day, "10:10", "11:00");
    expect(code(await approve(near))).toBe("409 BUFFER_OVERLAP");
    ok(await approve(near, { bufferReason: "Hai điểm đón gần nhau" }));
    const log = ok(await leader.get("/audit-events?entity=booking&action=APPROVE")).items[0];
    expect(log).toMatchObject({ reason: "Hai điểm đón gần nhau", newData: { bufferException: true } });
  });

  it("UT-026 xe hết hạn giấy tờ hoặc không an toàn không được duyệt, không được xuất bến", async () => {
    const day = addDays(today, 7);
    const old = ok(await hc1.post("/vehicle-bookings", { vehicleId: expired, purpose: "Đi công tác", destination: "Ngoại thành", startAt: at(day, "08:00"), endAt: at(day, "09:00") }));
    expect(code(await approve(old.id))).toBe("409 VEHICLE_BLOCKED");
    const t = await req(day, "13:00", "15:00");
    ok(await approve(t));
    expect(code(await lx2.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 1000, items }))).toBe("404 NOT_FOUND");
    expect(code(await lx1.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 1000, items: items.slice(1) }))).toBe("422 CHECKLIST_INCOMPLETE");
    const bad = items.map((x, i) => ({ ...x, ok: i !== 0 }));
    expect(code(await lx1.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 1000, items: bad }))).toBe("409 SAFETY_CHECK_FAILED");
    // Kết quả không đạt đã được lưu và xe bị tạm ngừng; kiểm tra lại đạt vẫn chưa đi được
    expect(code(await lx1.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 1000, items }))).toBe("409 VEHICLE_BLOCKED");
    expect((await lx1.post(`/vehicles/${car}/block`, { blocked: false, reason: "Tự mở lại xe" })).status).toBe(403);
    ok(await head.post(`/vehicles/${car}/block`, { blocked: false, reason: "Đã thay má phanh" }));
    const inc = ok(await lx1.post("/vehicle-incidents", { vehicleId: car, severity: "MAJOR", description: "Đèn báo động cơ sáng" }));
    expect(code(await lx1.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 1000, items }))).toBe("409 VEHICLE_BLOCKED");
    ok(await head.post(`/vehicle-incidents/${inc.id}/resolve`, { resolution: "Đã kiểm tra tại xưởng" }));
    ok(await head.post(`/vehicle-bookings/${t}/cancel`, { reason: "Kết thúc kiểm thử" }));
  });

  it("sửa số km xe nhập sai: chỉ người quản lý xe, bắt buộc lý do, không sửa khi xe đang trong chuyến", async () => {
    const [car0] = await getDb().select({ odo: vehicles.odometer }).from(vehicles).where(eq(vehicles.id, car));
    expect((await lx1.patch(`/vehicles/${car}`, { odometer: 900, odometerReason: "Nhập sai ban đầu" })).status).toBe(403);
    expect(code(await head.patch(`/vehicles/${car}`, { odometer: 900 }))).toBe("422 REASON_REQUIRED");
    ok(await head.patch(`/vehicles/${car}`, { odometer: 900, odometerReason: "Nhập sai số km ban đầu" }));
    expect(ok(await head.get(`/vehicles/${car}`)).detail.odometer).toBe(900);
    const log = ok(await leader.get("/audit-events?entity=vehicle&action=UPDATE_ODOMETER")).items[0];
    expect(log).toMatchObject({ reason: "Nhập sai số km ban đầu", oldData: { odometer: car0!.odo }, newData: { odometer: 900 } });
    const t = await req(addDays(today, 9), "08:00", "09:00");
    ok(await approve(t));
    ok(await lx1.post(`/vehicle-bookings/${t}/dispatch`, { odoStart: 900, items }));
    expect(code(await head.patch(`/vehicles/${car}`, { odometer: 950, odometerReason: "Sửa khi đang đi" }))).toBe("409 VEHICLE_ON_TRIP");
    ok(await head.post(`/vehicle-bookings/${t}/cancel`, { reason: "Kết thúc kiểm thử" }));
    ok(await head.patch(`/vehicles/${car}`, { odometer: car0!.odo, odometerReason: "Trả lại số km cho kịch bản sau" }));
  });

  it("hủy được chuyến Đang đi khi chưa đến giờ khởi hành; quá giờ thì không", async () => {
    const day = addDays(today, 8);
    const [car0] = await getDb().select({ odo: vehicles.odometer }).from(vehicles).where(eq(vehicles.id, car));
    const early = await req(day, "08:00", "09:00");
    ok(await approve(early));
    ok(await lx1.post(`/vehicle-bookings/${early}/dispatch`, { odoStart: 2000, items }));
    ok(await hc1.post(`/vehicle-bookings/${early}/cancel`, { reason: "Khách đổi lịch" }));
    const [b] = await getDb().select().from(vehicleBookings).where(eq(vehicleBookings.id, early));
    expect(b!.status).toBe("CANCELLED");
    const late = await req(day, "10:00", "11:00");
    ok(await approve(late));
    ok(await lx1.post(`/vehicle-bookings/${late}/dispatch`, { odoStart: 2000, items }));
    // Đưa chuyến về khung giờ đã qua (còn trống) để giờ khởi hành nằm trong quá khứ
    const past = addDays(today, -1);
    await getDb().update(vehicleBookings).set({ startAt: fromVn(past, "03:00"), endAt: fromVn(past, "04:00") }).where(eq(vehicleBookings.id, late));
    expect(code(await head.post(`/vehicle-bookings/${late}/cancel`, { reason: "Hủy muộn" }))).toBe("409 INVALID_TRANSITION");
    ok(await lx1.post(`/vehicle-bookings/${late}/return`, { odoEnd: 2005 }));
    // Chuyến đã kết thúc không hủy được
    expect(code(await hc1.post(`/vehicle-bookings/${late}/cancel`, { reason: "Hủy sau khi về" }))).toBe("409 INVALID_TRANSITION");
    // Trả số km về như cũ cho các kịch bản chuyến đi phía sau
    await getDb().update(vehicles).set({ odometer: car0!.odo }).where(eq(vehicles.id, car));
  });

  it("UT-023/024/028 năm chuyến thường = một việc LX.01; chuyến đặc biệt tách riêng LX.02; về muộn không đổi điểm", async () => {
    // Tạo chuyến đã hoàn thành ở tuần W1 để ghi điểm vào tháng kiểm thử
    const trip = async (i: number, kind: "NORMAL" | "SPECIAL") => {
      const day = addDays(W1, i);
      const id = await req(day, "08:00", "10:00", { tripKind: kind });
      ok(await approve(id));
      ok(await lx1.post(`/vehicle-bookings/${id}/dispatch`, { odoStart: 1000 + i * 10, items }));
      expect(code(await lx1.post(`/vehicle-bookings/${id}/return`, { odoEnd: 1 }))).toBe("422 INVALID_ODOMETER");
      expect(ok(await lx1.post(`/vehicle-bookings/${id}/return`, { odoEnd: 1009 + i * 10, costs: [{ label: "Gửi xe", amount: "20000" }], note: "Về muộn do tắc đường" })).km).toBe(9);
      return id;
    };
    for (let i = 0; i < 5; i++) await trip(i, "NORMAL");
    const special = await trip(5, "SPECIAL");
    const before = await getDb().$count(workPackages);
    expect(before).toBe(await getDb().$count(workPackages));
    expect(Number(row(await preview("LX"), lx1).assignedPoints)).toBe(0);
    const t = ok(await head.post("/vehicles/weekly-task", { driverId: lx1.employeeId, weekStart: W1 }));
    expect(t).toMatchObject({ trips: 5, created: true });
    expect(code(await head.post("/vehicles/weekly-task", { driverId: lx1.employeeId, weekStart: W1 }))).toBe("409 WEEK_TASK_EXISTS");
    const s = ok(await head.post("/vehicles/weekly-task", { driverId: lx1.employeeId, weekStart: W1, bookingId: special }));
    expect(code(await head.post("/vehicles/weekly-task", { driverId: lx1.employeeId, weekStart: W1, bookingId: special }))).toBe("409 NO_TRIPS");
    const [d1, d2] = [ok(await head.get(`/tasks/${t.taskId}`)), ok(await head.get(`/tasks/${s.taskId}`))];
    expect([d1.jobCode, Number(d1.totalPoints), d2.jobCode, Number(d2.totalPoints)]).toEqual(["LX.01", 8, "LX.02", 10]);
    expect(await getDb().$count(vehicleBookings, eq(vehicleBookings.workPackageId, t.taskId))).toBe(5);
    expect(await getDb().$count(workPackages)).toBe(before + 2);
    const p = row(await preview("LX"), lx1);
    expect([p.taskCount, Number(p.assignedPoints), Number(p.awardedPoints)]).toEqual([2, 18, 0]);
  });
});

describe("Lịch việc lặp lại theo từng người và giao việc tuần", () => {
  const A1 = "2028-04-03"; // thứ Hai đầu tiên của tháng 4
  const A2 = "2028-04-10";
  const A3 = "2028-04-17";
  const tpl = (over: J) => ({ departmentId: dept.BV, jobCode: "BAV.03", title: "Tuần tra", expectedOutput: "Sổ tuần tra đầy đủ", startWeekday: 1, dueWeekday: 5, ...over });
  const bv = (r: J) => r.results.find((x: J) => x.department === "Bảo vệ");
  const drafts = async (week: string) => (await getDb().select().from(workPackages).where(and(eq(workPackages.departmentId, dept.BV!), eq(workPackages.workWeekStart, week)))).filter((p) => p.status !== "DA_HUY");
  let shared: J;

  it("kiểm tra đầu vào: 2 tuần/lần cần tuần bắt đầu; tỷ phần đủ 100%; người phải cùng nhóm; nhân viên không cấu hình được", async () => {
    expect(code(await head.post("/work-templates", tpl({ assigneeIds: [bv1.employeeId], recurrence: "BIWEEKLY" })))).toBe("400 INVALID_INPUT");
    expect(code(await head.post("/work-templates", tpl({ assigneeIds: [bv1.employeeId, bv2.employeeId], shares: { [bv1.employeeId!]: "0.5", [bv2.employeeId!]: "0.4" } })))).toBe("422 INVALID_ALLOCATION");
    expect(code(await head.post("/work-templates", tpl({ assigneeIds: [bv1.employeeId, tv1.employeeId] })))).toBe("422 EMPLOYEE_GROUP_MISMATCH");
    expect(code(await bv1.post("/work-templates", tpl({ assigneeIds: [bv1.employeeId] })))).toBe("403 PERMISSION_DENIED");
  });

  it("tạo nháp theo chu kỳ hằng tuần / 2 tuần / hằng tháng; chạy lại không trùng; nhân viên chưa thấy nháp", async () => {
    ok(await head.post("/work-templates", tpl({ title: "Tuần tra hằng tuần", scopeKey: "Cổng chính", assigneeIds: [bv1.employeeId] })));
    ok(await head.post("/work-templates", tpl({ title: "Kiểm tra PCCC", scopeKey: "PCCC", recurrence: "BIWEEKLY", anchorWeek: A1, assigneeIds: [bv2.employeeId] })));
    ok(await head.post("/work-templates", tpl({ title: "Tổng kiểm tra tháng", scopeKey: "Toàn khu", recurrence: "MONTHLY", assigneeIds: [bv1.employeeId] })));
    shared = ok(await head.post("/work-templates", tpl({ title: "Trực sự kiện chung", scopeKey: "Sảnh", assigneeIds: [bv1.employeeId, bv2.employeeId], shares: { [bv1.employeeId!]: "0.6", [bv2.employeeId!]: "0.4" } })));
    // Lưu được nhưng báo trước: mã chưa có hiệu lực ở tuần tới gần nhất (kiểm thử chạy ở năm 2028)
    expect(shared.problems.every((x: string) => /BAV.03/.test(x))).toBe(true);
    const g1 = ok(await head.post("/work-templates/generate-all", { weekStart: A1 }));
    expect(bv(g1)).toMatchObject({ created: 4, alreadyExists: 0, error: null });
    expect(bv(ok(await head.post("/work-templates/generate-all", { weekStart: A1 })))).toMatchObject({ created: 0, alreadyExists: 4 });
    expect(await drafts(A1)).toHaveLength(4);
    expect(bv(ok(await head.post("/work-templates/generate-all", { weekStart: A2 })))).toMatchObject({ created: 2 });
    expect(bv(ok(await head.post("/work-templates/generate-all", { weekStart: A3 })))).toMatchObject({ created: 3 });
    expect((await drafts(A3)).map((p) => p.title).sort()).toEqual(["Kiểm tra PCCC", "Trực sự kiện chung", "Tuần tra hằng tuần"]);
    expect(ok(await bv1.get(`/week?weekStart=${A1}`)).planned).toHaveLength(0);
  });

  it("việc chung: một gói, một điểm, chia 60/40 theo tỷ lệ Trưởng phòng đặt", async () => {
    const p = (await drafts(A1)).find((x) => x.templateId === shared.id)!;
    const d: J = ok(await head.get(`/tasks/${p.id}`));
    const pts = (w: Actor) => new Decimal(d.assignments.find((a: J) => a.employeeId === w.employeeId).assignedPoints);
    expect(d.assignments).toHaveLength(2);
    expect(pts(bv1).add(pts(bv2)).eq(d.totalPoints)).toBe(true);
    expect(pts(bv1).div(d.totalPoints).toFixed(2)).toBe("0.60");
  });

  it("bảng theo từng người: điểm dự kiến tuần/tháng; sửa chỉ áp dụng lần tạo sau; sao chép việc riêng sang người khác", async () => {
    const b: J = ok(await head.get(`/work-templates?departmentId=${dept.BV}&month=2028-04`));
    const p1 = b.people.find((p: J) => p.id === bv1.employeeId);
    expect(p1.templates).toHaveLength(3);
    const one = Number(p1.templates.find((t: J) => t.title === "Tuần tra hằng tuần").points);
    // Tháng 4/2028 có 4 thứ Hai: hằng tuần ×4 + hằng tháng ×1 + 60% việc chung ×4
    expect(Number(p1.weeklyPoints)).toBeCloseTo(one + one * 0.6, 6);
    expect(Number(p1.monthPoints)).toBeCloseTo(one * 4 + one + one * 0.6 * 4, 6);
    expect(code(await bv1.get(`/work-templates?departmentId=${dept.BV}`))).toMatch(/^40[34]/);
    const t = p1.templates.find((x: J) => x.title === "Tuần tra hằng tuần");
    ok(await head.patch(`/work-templates/${t.id}`, { ...tpl({ title: "Tuần tra hằng tuần", scopeKey: "Cổng chính", dueWeekday: 6, assigneeIds: [bv1.employeeId] }) }));
    expect((await drafts(A1)).find((x) => x.templateId === t.id)!.dueAt).toEqual(fromVn(addDays(A1, 4), "17:30"));
    expect(ok(await head.post("/work-templates/copy", { fromEmployeeId: bv1.employeeId, toEmployeeId: bv2.employeeId }))).toEqual({ copied: 2 });
    expect(code(await head.post("/work-templates/copy", { fromEmployeeId: bv1.employeeId, toEmployeeId: tv1.employeeId }))).toBe("422 EMPLOYEE_GROUP_MISMATCH");
  });

  it("người đang nghỉ bị bỏ qua kèm lý do; mã chưa duyệt báo trước khi lưu", async () => {
    ok(await it_.patch(`/employees/${bv2.employeeId}`, { employmentStatus: "LEAVE" }));
    const r = bv(ok(await head.post("/work-templates/generate-all", { weekStart: "2028-04-24" })));
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(r.skipped.every((s: J) => /nghỉ/.test(s.reason))).toBe(true);
    ok(await it_.patch(`/employees/${bv2.employeeId}`, { employmentStatus: "ACTIVE" }));
    const draft = ok(await head.post("/work-templates", tpl({ jobCode: "BAV.01", title: "Mã chưa duyệt", assigneeIds: [bv1.employeeId] })));
    expect(draft.problems.some((x: string) => /BAV.01/.test(x))).toBe(true);
    ok(await head.del(`/work-templates/${draft.id}`));
  });

  it("Giao việc tuần: một nút công bố nháp mọi nhóm; nhân viên nhận việc; bấm lại không còn gì để giao", async () => {
    expect(code(await bv1.post("/work-plans/week", { weekStart: A1 }))).toBe("403 PERMISSION_DENIED");
    const w: J = ok(await head.get(`/work-plans/week?weekStart=${A1}`));
    expect(w.groups.find((g: J) => g.departmentId === dept.BV)).toMatchObject({ drafts: 4, published: 0 });
    const r: J = ok(await head.post("/work-plans/week", { weekStart: A1 }));
    expect(r.results.find((x: J) => x.department === "Bảo vệ")).toMatchObject({ published: 4, error: null });
    expect(ok(await bv1.get(`/week?weekStart=${A1}`)).planned).toHaveLength(3);
    expect(code(await head.post("/work-plans/week", { weekStart: A1 }))).toBe("409 NOTHING_TO_PUBLISH");
  });

  it("mọi nhóm được tự đề xuất việc phát sinh", async () => {
    const p = ok(await bv1.post("/proposals", { weekStart: A2, jobCode: "BAV.03", title: "Tuần tra thêm khu kho", expectedOutput: "Sổ tuần tra khu kho", dueDate: addDays(A2, 4), reason: "Kho nhận hàng ban đêm" }));
    expect(p.status).toBe("SUBMITTED");
  });
});

describe("Ghi nhận bổ sung việc đã làm (lùi ngày)", () => {
  // Giả lập hôm nay là 28/04/2028 (đồng hồ của máy chủ ứng dụng; CSDL không đổi)
  const NOW = new Date("2028-04-28T10:00:00+07:00");
  const W = "2028-04-24";
  const base = (over: J = {}) => body([bv1], { departmentCode: "BV", jobCode: "BAV.03", workWeekStart: W, title: "Tuần tra bổ sung", scopeKey: `Bổ sung ${Math.random()}`, adHocReason: null, startAt: at(W, "08:00"), dueAt: at("2028-04-25", "09:00"), ...over });

  it("Trưởng phòng: hạn đã qua phải ghi lý do; lùi quá 30 ngày bị chặn; giao ngay, không tính quá hạn", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      const h = await actor(["OFFICE_HEAD"], { name: "TP ghi nhận bổ sung" });
      expect(code(await h.post("/tasks", base({ workWeekStart: "2028-03-27", startAt: at("2028-03-27", "08:00"), dueAt: at("2028-03-28") })))).toBe("422 BACKFILL_TOO_OLD");
      expect(code(await h.post("/tasks", base()))).toBe("422 BACKFILL_REASON_REQUIRED");
      const r = ok(await h.post("/tasks", base({ backfillReason: "Đã tuần tra thứ Ba, quên tạo việc" })));
      expect(r.publishState).toBe("PUBLISHED");
      const d: J = ok(await h.get(`/tasks/${r.id}`));
      expect([d.backfillReason, d.isOverdue]).toEqual(["Đã tuần tra thứ Ba, quên tạo việc", false]);
      const overdue = ok(await h.get(`/tasks?overdue=1&departmentId=${dept.BV}&pageSize=100`)).items.map((x: J) => x.id);
      expect(overdue).not.toContain(r.id);
      // Hạn còn tới (giờ 9h hôm nay đã qua nhưng 17h chưa tới) thì là việc thường, không cần lý do
      expect(code(await h.post("/tasks", base({ workWeekStart: W, startAt: at("2028-04-28", "08:00"), dueAt: at("2028-04-28", "17:00") })))).not.toBe("422 BACKFILL_REASON_REQUIRED");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Nhân viên đề xuất việc đã làm: cần lý do; duyệt xong là việc ghi nhận bổ sung đã giao", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      const h = await actor(["OFFICE_HEAD"], { name: "TP duyệt bổ sung" });
      const nv = new Actor(await createSession(getDb(), bv1.userId, null, "test"), bv1.userId, bv1.employeeId);
      const p = { weekStart: W, startDate: "2028-04-25", jobCode: "BAV.03", title: "Trực thay ca đêm", expectedOutput: "Sổ trực ca đêm", scopeKey: "Ca đêm 25/4", dueDate: "2028-04-26" };
      expect(code(await nv.post("/proposals", p))).toBe("422 BACKFILL_REASON_REQUIRED");
      expect(code(await nv.post("/proposals", { ...p, weekStart: "2028-03-20", startDate: "2028-03-21", dueDate: "2028-03-22", backfillReason: "Quá lâu" }))).toBe("422 BACKFILL_TOO_OLD");
      const pr = ok(await nv.post("/proposals", { ...p, backfillReason: "Trực thay ca, chưa kịp tạo việc" }));
      const dec = ok(await h.post(`/proposals/${pr.id}/decide`, { approve: true }));
      const d: J = ok(await h.get(`/tasks/${dec.taskId}`));
      expect([d.publishState, d.backfillReason, d.isOverdue]).toEqual(["PUBLISHED", "Trực thay ca, chưa kịp tạo việc", false]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Kỳ tháng, báo cáo và Kế toán", () => {
  const lock = async (d: string, month = M) => {
    const list = ok(await head.get(`/monthly/reports?month=${month}&departmentId=${dept[d]}`)).items as J[];
    const working = list.find((x) => !["LOCKED", "SUPERSEDED"].includes(x.status)) ?? ok(await head.post("/monthly/reports", { departmentId: dept[d], month }));
    ok(await head.post(`/monthly/reports/${working.id}/submit`));
    const p = await preview(d, month);
    return { id: working.id as string, r: await leader.post(`/monthly/reports/${working.id}/approve-lock`, { expectedHash: p.hash }), p };
  };
  let v1: string, v2: string;

  it("UT-009/033/034 thiếu mục tiêu, còn việc hoặc tranh chấp thì không chốt được và nêu lý do", async () => {
    const t = await give([hc1], { workWeekStart: "2028-03-20", startAt: at("2028-03-20", "08:00"), dueAt: at("2028-03-24"), title: "Việc cuối kỳ" });
    const a = await lock("HC");
    expect(code(a.r)).toBe("409 MONTH_NOT_READY");
    const why = (r: J) => r.body.error.details.map((x: J) => x.reason);
    expect(why(a.r)).toEqual(expect.arrayContaining(["TARGET_NOT_APPROVED", "TASK_NOT_REVIEWED"]));
    expect(row(a.p, hc1)).toMatchObject({ kpi: null, grade: null });
    ok(await leader.post(`/monthly/reports/${a.id}/return`, { reason: "Hoàn tất các việc còn lại" }));
    await submit(hc1, t.asg(hc1));
    ok(await accept(t.asg(hc1), "0.7"));
    const ap = ok(await hc1.post("/appeals", { assignmentId: t.asg(hc1), reason: "Chưa đồng ý mức nghiệm thu" }));
    // Các việc giao nhầm trong kiểm thử cần lãnh đạo xác nhận
    for (const x of ok(await leader.get(`/exceptions?month=${M}&status=OPEN`)).items) await leader.post(`/exceptions/${x.id}/decide`, { approve: true, reason: "Xác nhận giao nhầm" });
    expect(ok(await leader.get(`/exceptions?month=${M}&status=OPEN`)).total).toBe(0);
    const total = async (w: Actor) => new Decimal(row(await preview("HC"), w).awardedPoints);
    const [x, y] = [await total(hc1), await total(hc2)];
    // UT-007: đạt đúng 100% là A; UT-008: vượt mục tiêu không bị chặn ở 100
    await target(hc1, x.toFixed());
    await target(hc2, y.div("1.2").toDecimalPlaces(4).toFixed());
    const b = await lock("HC");
    expect(why(b.r)).toEqual(["OPEN_APPEAL"]);
    ok(await leader.post(`/monthly/reports/${b.id}/return`, { reason: "Xử lý tranh chấp trước" }));
    ok(await leader.post(`/appeals/${ap.id}/decide`, { outcome: "REJECTED", reason: "Mức nghiệm thu đúng tiêu chí" }));
    const p = await preview("HC");
    expect(p.blockers).toEqual([]);
    expect([Number(row(p, hc1).kpi), row(p, hc1).grade]).toEqual([100, "A"]);
    expect(Number(row(p, hc2).kpi)).toBeGreaterThan(119.9);
    expect(row(p, hc2).grade).toBe("A");
  });

  it("UT-013/015 Kế toán không thấy bản chưa phát hành, kể cả khi đoán mã", async () => {
    const id = ok(await head.get(`/monthly/reports?month=${M}&departmentId=${dept.HC}`)).items[0].id;
    expect((await acc.get(`/official-reports/${id}`)).status).toBe(404);
    expect((await acc.post(`/official-reports/${id}/acknowledge`)).status).toBe(404);
    expect((await acc.get(`/monthly/reports/${id}/export?format=csv`)).status).toBe(409);
    for (const u of [`/monthly/reports/${id}`, "/tasks?month=2028-03", "/employees"]) {
      const r = await acc.get(u);
      expect(r.status === 404 || r.body.total === 0, u).toBe(true);
    }
    for (const u of ["/monthly/overview", "/reviews/queue", "/workload", "/kpi/targets", `/monthly/previews?departmentId=${dept.HC}&month=${M}`]) expect((await acc.get(u)).status, u).toBe(403);
    const other = await actor(["EMPLOYEE"], { employeeId: ok(await it_.post("/employees", { employeeCode: "K7-LT9", fullName: "Người ngoài", jobTitle: "Lễ tân", departmentId: dept.LT })).id });
    expect((await other.get(`/monthly/reports/${id}/export?format=csv`)).status).toBe(403);
  });

  it("UT-035/039 khóa kỳ: tổng sổ điểm khớp chi tiết từng số lẻ; sửa thường bị từ chối", async () => {
    const { id, r } = await lock("HC");
    ok(r);
    v1 = id;
    const rep = ok(await leader.get(`/monthly/reports/${id}`));
    for (const w of [hc1, hc2]) {
      const rw = row(rep.sheet, w);
      const detail = rw.tasks.reduce((n: InstanceType<typeof Decimal>, t: J) => n.add(t.awardedPoints ?? 0), new Decimal(0));
      const [l] = await getDb().select({ s: sql<string>`sum(delta)::text` }).from(taskScoreLedger).where(and(eq(taskScoreLedger.employeeId, w.employeeId!), eq(taskScoreLedger.performanceMonth, M)));
      expect(detail.toFixed(6)).toBe(rw.awardedPoints);
      expect(new Decimal(l!.s).toFixed(6)).toBe(rw.awardedPoints);
    }
    expect(code(await head.post("/tasks", body([hc1], { scopeKey: "Sau khóa" })))).toBe("409 PERIOD_LOCKED");
    expect(code(await head.put(`/kpi/targets/${hc1.employeeId}/${M}`, { monthlyPoints: "1", reason: "Sửa sau khóa" }))).toBe("409 PERIOD_LOCKED");
    // Việc của nhóm khác nhưng có người thuộc nhóm đã khóa cũng bị chặn
    expect(code(await head.post("/tasks", body([ns1, hc1], { departmentCode: "NS", jobCode: "NS.01", scopeKey: "Liên nhóm sau khóa" })))).toBe("409 PERIOD_LOCKED");
  });

  it("UT-037 Kế toán tiếp nhận V1; bản tổng hợp không có chi tiết công việc", async () => {
    const o = ok(await acc.get(`/official-reports/${v1}`));
    expect(o.rows.find((r: J) => r.employeeId === hc1.employeeId)).toMatchObject({ grade: "A" });
    expect(JSON.stringify(o)).not.toMatch(/Việc cuối kỳ|tasks|managerNote/);
    const full = Buffer.from(await (await head.get(`/monthly/reports/${v1}/export?format=xlsx`)).raw.arrayBuffer());
    const brief = Buffer.from(await (await acc.get(`/monthly/reports/${v1}/export?format=xlsx`)).raw.arrayBuffer());
    const sheets = async (b: Buffer) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(b as unknown as ArrayBuffer);
      return wb.worksheets.map((s) => s.name);
    };
    expect(await sheets(full)).toContain("Chi_tiet");
    expect(await sheets(brief)).toEqual(["Tong_hop", "Tham_so_phien_ban"]);
    expect((await head.post(`/official-reports/${v1}/acknowledge`)).status).toBe(403);
    expect(code(await acc.post(`/official-reports/${v1}/processing`, { status: "PROCESSED" }))).toBe("409 NOT_ACKNOWLEDGED");
    ok(await acc.post(`/official-reports/${v1}/acknowledge`));
    expect(code(await acc.post(`/official-reports/${v1}/acknowledge`))).toBe("409 ALREADY_ACKNOWLEDGED");
    ok(await acc.post(`/official-reports/${v1}/processing`, { status: "PROCESSED", note: "Đã nhập bảng lương" }));
  });

  it("UT-036/037/038 sửa sau khóa: chỉ lãnh đạo, sinh V2, V1 bất biến; Kế toán phải xác nhận lại và thấy cảnh báo chênh lệch", async () => {
    const hash = ok(await leader.get(`/monthly/reports/${v1}`)).sha256;
    expect((await head.post(`/monthly/reports/${v1}/revision`, { reason: "Trưởng phòng tự mở kỳ" })).status).toBe(403);
    const rev = ok(await leader.post(`/monthly/reports/${v1}/revision`, { reason: "Điều chỉnh mục tiêu theo quyết định" }));
    await target(hc1, new Decimal(row(await preview("HC"), hc1).awardedPoints).mul(2).toFixed());
    const { id, r } = await lock("HC");
    ok(r);
    expect(id).toBe(rev.id);
    v2 = id;
    expect(ok(await leader.get(`/monthly/reports/${v1}`))).toMatchObject({ status: "SUPERSEDED", sha256: hash });
    const list = ok(await acc.get(`/official-reports?month=${M}`)).items as J[];
    const [n2, n1] = [list.find((x) => x.id === v2), list.find((x) => x.id === v1)];
    expect([n2.mine, n2.needsReconciliation, n1.mine.processingStatus]).toEqual([null, true, "PROCESSED"]);
    const d = ok(await acc.get(`/official-reports/${v2}`));
    expect(d.changes).toHaveLength(1);
    expect(d.changes[0]).toMatchObject({ employeeId: hc1.employeeId, before: { grade: "A" }, after: { grade: "C" } });
    ok(await acc.post(`/official-reports/${v2}/acknowledge`));
    ok(await acc2.post(`/official-reports/${v2}/acknowledge`));
    // V1 vẫn tải lại được đúng tệp cũ
    const again = await acc.get(`/monthly/reports/${v1}/export?format=xlsx`);
    expect(again.status).toBe(200);
  });

  it("UT-010 nghỉ hợp lệ trọn tháng: Không đánh giá, không phải 0 hoặc C, vẫn chốt được kỳ", async () => {
    expect(row(await preview("BEP"), nb1)).toMatchObject({ grade: null });
    const x = ok(await head.post("/exceptions", { employeeId: nb1.employeeId, performanceMonth: M, exceptionType: "VALID_LEAVE", reason: "Nghỉ thai sản trọn tháng" }));
    expect((await head.post(`/exceptions/${x.id}/decide`, { approve: true, resolution: "NOT_EVALUATED", reason: "Trưởng phòng tự duyệt" })).status).toBe(403);
    ok(await leader.post(`/exceptions/${x.id}/decide`, { approve: true, resolution: "NOT_EVALUATED", reason: "Đúng hồ sơ nghỉ" }));
    const { id, r, p } = await lock("BEP");
    expect(p.blockers.filter((b: J) => b.employeeId === nb1.employeeId)).toEqual([]);
    ok(r);
    const rw = row(ok(await leader.get(`/monthly/reports/${id}`)).sheet, nb1);
    expect(rw).toMatchObject({ evaluation: "NOT_EVALUATED_VALID_ABSENCE", kpi: null, grade: null });
    const csv = await (await head.get(`/monthly/reports/${id}/export?format=csv`)).raw.text();
    expect(csv).toContain("NOT_EVALUATED_VALID_ABSENCE");
    for (const f of ["pdf", "xlsx"]) expect((await head.get(`/monthly/reports/${id}/export?format=${f}`)).status).toBe(200);
    expect(ok(await nb1.get(`/me/kpi?month=${M}`)).row.evaluation).toBe("NOT_EVALUATED_VALID_ABSENCE");
  });

  it("UT-042 nghỉ một phần: lãnh đạo duyệt giảm mục tiêu, giữ phiên bản cũ; UT-032 làm thêm không tự tăng mục tiêu", async () => {
    await target(lt1, "20");
    const x = ok(await head.post("/exceptions", { employeeId: lt1.employeeId, performanceMonth: M, exceptionType: "VALID_LEAVE", reason: "Nghỉ phép năm hai tuần" }));
    ok(await leader.post(`/exceptions/${x.id}/decide`, { approve: true, resolution: "ADJUST_TARGET", newTarget: "10", reason: "Quy đổi theo ngày công" }));
    const t = ok(await head.get(`/kpi/targets?month=${M}&departmentId=${dept.LT}`)).items.find((e: J) => e.id === lt1.employeeId);
    expect(t.history.map((h: J) => [h.approvalState, Number(h.monthlyPoints)])).toEqual([["APPROVED", 10], ["RETIRED", 20]]);
    const extra = await give([lt1], { departmentCode: "LT", jobCode: "LET.01", title: "Trực thêm giờ sự kiện" });
    await submit(lt1, extra.asg(lt1));
    ok(await accept(extra.asg(lt1), "1", { criteriaPassed: null }));
    const r = row(await preview("LT"), lt1);
    expect([Number(r.target), Number(r.awardedPoints), Number(r.kpi)]).toEqual([10, 10, 100]);
  });

  it("ngưỡng A/B/C riêng theo nhóm chỉ áp dụng sau khi lãnh đạo duyệt", async () => {
    const g = ok(await head.post("/kpi/grade-policies", { departmentId: dept.LT, effectiveFromMonth: M, aMin: "110", bMin: "90", note: "Ngưỡng riêng nhóm Lễ tân" }));
    expect(row(await preview("LT"), lt1).grade).toBe("A");
    expect((await head.post(`/kpi/grade-policies/${g.id}/decide`, { approve: true })).status).toBe(403);
    ok(await leader.post(`/kpi/grade-policies/${g.id}/decide`, { approve: true }));
    expect(row(await preview("LT"), lt1).grade).toBe("B");
    expect((await preview("HC", "2028-04")).policy.aMin).toBe("100.0000");
  });

  it("dự báo tách khỏi kết quả", async () => {
    const p = await preview("LX");
    expect(p.forecast).toEqual([]);
    await target(lx1, "18");
    const f = (await preview("LX")).forecast.find((x: J) => x.employeeId === lx1.employeeId);
    expect([Number(f.earnedOnly), Number(f.withPending), Number(f.withAll)]).toEqual([0, 0, 100]);
  });
});

describe("Chuyển nhóm, nghỉ việc, nhập dữ liệu", () => {
  it("UT-043 chuyển nhóm giữa tháng: hai phần theo nhóm, một kết quả, không tính hai lần", async () => {
    const month = vnMonth();
    const today = vnDate();
    const e = ok(await it_.post("/employees", { employeeCode: "K7-CHUYEN", fullName: "Người chuyển nhóm", jobTitle: "Lễ tân", departmentId: dept.LT }));
    await getDb().execute(sql`UPDATE group_memberships SET effective_from = ${`${month}-01`} WHERE employee_id = ${e.id}`);
    const from = `${month}-02`;
    const when = from <= today ? from : today;
    ok(await it_.patch(`/employees/${e.id}`, { departmentId: dept.TV, jobTitle: "Tạp vụ", transferDate: when, reason: "Điều chuyển theo quyết định" }));
    const [inLt, inTv] = [await preview("LT", month), await preview("TV", month)];
    const find = (p: J) => p.rows.filter((r: J) => r.employeeId === e.id);
    expect([find(inLt).length, find(inTv).length]).toEqual([0, 1]);
    if (when > `${month}-01`) expect(find(inTv)[0].groupSlices.map((s: J) => s.departmentCode)).toEqual(["LT", "TV"]);
    // Kỳ trước khi chuyển vẫn thuộc nhóm cũ
    const { departmentsOfMonth } = await import("@/server/services/period");
    expect((await departmentsOfMonth(getDb(), [e.id], "2020-01")).get(e.id)).toBe(dept.LT);
    expect(code(await it_.patch(`/employees/${e.id}`, { departmentId: dept.LT, jobTitle: "Lễ tân", transferDate: "2099-01-01" }))).toBe("422 INVALID_DATES");
  });

  it("UT-044 nghỉ việc: thu hồi đăng nhập ngay, kết quả KPI cũ giữ nguyên", async () => {
    ok(await hc2.get("/auth/me"));
    ok(await it_.del(`/employees/${hc2.employeeId}`));
    expect((await hc2.get("/auth/me")).status).toBe(401);
    expect(row(ok(await leader.get(`/monthly/reports/${ok(await head.get(`/monthly/reports?month=${M}&departmentId=${dept.HC}`)).items[0].id}`)).sheet, hc2)).toMatchObject({ employeeCode: "K7-HC2", grade: "A" });
  });

  it("UT-045/046 nhập Excel: lỗi thì không ghi gì; mã đã dùng chỉ sinh bản dự thảo, không ghi đè", async () => {
    const heads = ["Mã công việc", "Bộ phận", "Nhóm công việc", "Tên công việc", "Mô tả thành phần", "Đơn vị tính", "Tính chất", "Độ khó (1-5)", "Tiêu chuẩn nghiệm thu", "Bằng chứng", "Phạm vi loại trừ", "Đối tượng trực tiếp"];
    const upload = async (rows: (string | number)[][], commit: boolean, who = head) => {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet("DM").addRows([heads, ...rows]);
      const f = new FormData();
      f.set("file", new File([new Uint8Array(await wb.xlsx.writeBuffer())], "dm.xlsx"));
      if (commit) f.set("commit", "1");
      return call(who.token, "POST", "/catalog/import", f);
    };
    const line = (c: string, d: number): (string | number)[] => [c, "Nhân sự", "Nhân sự", "Mã nhập thử", "Mô tả sản phẩm", "Nhiệm vụ độc lập", "", d, "Đủ sản phẩm", "", "", ""];
    const bad = [line("NS.90", 3), line("NS.90", 3), line("NS.91", 9)];
    expect(ok(await upload(bad, false))).toMatchObject({ committed: false, created: 1, errors: 2 });
    expect(code(await upload(bad, true))).toBe("422 IMPORT_HAS_ERRORS");
    expect((await head.get("/catalog/NS.90")).status).toBe(404);
    const ns01 = async () => ok(await head.get(`/catalog?month=${M}&departmentCode=NS`)).items.find((x: J) => x.code === "NS.01");
    const used = await ns01();
    const before = await getDb().select().from(jobVersions).where(eq(jobVersions.id, used.versionId));
    expect(ok(await upload([line("NS.01", 5)], true))).toMatchObject({ updated: 1 });
    expect(await getDb().select().from(jobVersions).where(eq(jobVersions.id, used.versionId))).toEqual(before);
    expect(await ns01()).toMatchObject({ versionNo: used.versionNo, officialEnabled: true, pendingVersion: { state: "DRAFT" } });
    expect((await upload([line("NS.92", 2)], true, hc1)).status).toBe(403);
  });
});

