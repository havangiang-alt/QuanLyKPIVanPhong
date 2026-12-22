/** KIỂM THỬ HỒI QUY kỳ theo quy chế 5 bộ phận cũ. Luồng nghiệp vụ và các ca UAT P0, gọi qua đúng route handler với CSDL thật (kpi_test). */
import { sql } from "drizzle-orm";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db";
import { parseCsv } from "@/lib/csv";
import { seedReference } from "@/server/seed";
import { type Actor, actor, approveLegacyPolicy, call, code, ok } from "./helpers";

const MONTH = "2027-01";
const WEEK = "2027-01-04";
let admin: Actor, leader: Actor, mHc: Actor, mLt: Actor, a: Actor, b: Actor, lt1: Actor, lt2: Actor, bv: Actor;
const dept: Record<string, string> = {};

const task = (over: Record<string, unknown> = {}) => ({
  departmentCode: "HC",
  workWeekStart: WEEK,
  jobCode: "SK.02",
  title: "Kịch bản sự kiện",
  expectedOutput: "Kịch bản được phê duyệt",
  startAt: "2027-01-04T08:00:00+07:00",
  dueAt: "2027-01-08T17:00:00+07:00",
  unitQuantity: "1",
  scaleFactor: "1.5",
  scaleReason: "Nhiều phân đoạn",
  assignees: [{ employeeId: a.employeeId }],
  ...over,
});
/** Giao đột xuất (công bố ngay) và trả về id gói + các lượt việc. */
async function assign(m: Actor, over: Record<string, unknown> = {}) {
  const r = ok(await m.post("/tasks", task({ adHocReason: "Phát sinh trong tuần", ...over })));
  const d = ok(await m.get(`/tasks/${r.id}`));
  return { id: r.id as string, detail: d, asg: d.assignments as { id: string; employeeId: string; assignedPoints: string }[] };
}
async function finish(who: Actor, m: Actor, assignmentId: string, rate: string) {
  ok(await who.post(`/me/tasks/${assignmentId}/progress`, { status: "DANG_THUC_HIEN" }));
  ok(await who.post(`/me/tasks/${assignmentId}/submit`, { completionNote: "Đã hoàn thành" }));
  return ok(await m.post(`/reviews/${assignmentId}`, { outcome: "ACCEPT", acceptanceRate: rate, comment: "Nhận xét nghiệm thu" }));
}
const setTarget = async (m: Actor, employeeId: string, points: string, month = MONTH) => {
  const t = ok(await m.put(`/kpi/targets/${employeeId}/${month}`, { monthlyPoints: points, reason: "Kiểm thử" }));
  ok(await leader.post(`/kpi/targets/${t.id}/approve`));
};
const preview = async (who: Actor, d: string, month = MONTH) => ok(await who.get(`/monthly/previews?departmentId=${dept[d]}&month=${month}`));
const row = (p: { rows: Record<string, string | null>[] }, who: Actor) => p.rows.find((r) => r.employeeId === who.employeeId)!;

beforeAll(async () => {
  await seedReference({ withEmployees: false });
  admin = await actor(["SYSTEM_ADMIN"], { name: "Admin Test" });
  leader = await actor(["COMPANY_LEADER"], { name: "Lãnh đạo Test" });
  mHc = await actor(["DEPARTMENT_MANAGER"], { depts: ["HC"] });
  mLt = await actor(["DEPARTMENT_MANAGER"], { depts: ["LT"] });
  for (const d of ok(await admin.get("/departments")).items) dept[d.code] = d.id;
  const titles: Record<string, string[]> = { HC: ["Nhân viên hành chính"], LT: ["Lễ tân"], TV: ["Tạp vụ"], BEP: ["Bếp chính", "Phụ bếp"], BV: ["Bảo vệ"] };
  for (const [c, positions] of Object.entries(titles)) ok(await admin.patch(`/departments/${dept[c]}`, { positions }));
  const staff = async (c: string, d: string, jobTitle = titles[d]![0]!) => {
    const e = ok(await admin.post("/employees", { employeeCode: c, fullName: `Nhân viên ${c}`, jobTitle, departmentId: dept[d] }));
    return actor(["EMPLOYEE"], { employeeId: e.id });
  };
  [a, b, lt1, lt2, bv] = [await staff("T-HC1", "HC"), await staff("T-HC2", "HC"), await staff("T-LT1", "LT"), await staff("T-LT2", "LT"), await staff("T-BV1", "BV")] as [Actor, Actor, Actor, Actor, Actor];
});
afterAll(closeDb);

describe("Trước khi cấu hình được duyệt", () => {
  it("chính sách dự thảo: không giao việc chính thức, không có T thì không xếp loại", async () => {
    expect(code(await mHc.post("/tasks", task({ adHocReason: "Phát sinh trong tuần" })))).toBe("409 UNAPPROVED_JOB");
    const p = await preview(mHc, "HC");
    expect(p.blockers.map((x: { code: string }) => x.code)).toEqual(expect.arrayContaining(["UNAPPROVED_POLICY", "PILOT_START_NOT_SET", "MONTH_RULE_NOT_CONFIRMED", "TARGET_NOT_APPROVED"]));
    expect(row(p, a)).toMatchObject({ kpi: null, grade: null });
  });

  it("lãnh đạo duyệt chính sách và thiết lập; quản trị không được duyệt thay", async () => {
    const policy = ok(await leader.get("/kpi/policies")).items.find((p: { calcMode: string }) => p.calcMode === "LEGACY_5");
    expect(policy).toMatchObject({ approvalState: "DRAFT", aMin: "95.0000", bMin: "80.0000" });
    expect(code(await admin.post(`/kpi/policies/${policy.id}/approve`, { effectiveMonth: MONTH }))).toBe("403 PERMISSION_DENIED");
    expect(code(await mHc.post(`/kpi/policies/${policy.id}/approve`, { effectiveMonth: MONTH }))).toBe("403 PERMISSION_DENIED");
    // Sau nâng cấp không duyệt mới quy chế cũ; dựng kỳ cũ đã duyệt từ trước để kiểm tra nó vẫn tính đúng
    expect(code(await leader.post(`/kpi/policies/${policy.id}/approve`, { effectiveMonth: MONTH }))).toBe("409 LEGACY_POLICY_CLOSED");
    await approveLegacyPolicy(MONTH, leader.userId);
    for (const [k, value] of [["pilot_start_month", MONTH], ["performance_month_rule", "END_DATE"]]) {
      ok(await admin.put(`/admin/settings/${k}`, { value }));
      ok(await leader.post(`/admin/settings/${k}/decide`, { approve: true }));
    }
  });
});

describe("Giao việc", () => {
  it("UAT-CAT-01 mã dự thảo bị chặn", async () => {
    const r = await mLt.post("/tasks", task({ departmentCode: "LT", jobCode: "LET.07", scaleFactor: "1", assignees: [{ employeeId: lt1.employeeId }] }));
    expect(code(r)).toBe("409 UNAPPROVED_JOB");
  });

  it("UAT-CAT-02 duyệt LET.07 và LET.01 rồi giao được", async () => {
    ok(await leader.post("/catalog/LET.07/approve", { effectiveMonth: MONTH }));
    ok(await leader.post("/catalog/approve-bulk", { codes: ["LET.01"], effectiveMonth: MONTH }));
    const t = await assign(mLt, { departmentCode: "LT", jobCode: "LET.07", scaleFactor: "1", title: "Quản lý văn thư", assignees: [{ employeeId: lt1.employeeId }] });
    expect(Number(t.detail.totalPoints)).toBe(6);
    ok(await mLt.del(`/tasks/${t.id}`, { kind: "ASSIGNMENT_ERROR", reason: "Giao nhầm khi kiểm thử" }));
    const ex = ok(await leader.get(`/exceptions?month=${MONTH}&status=OPEN`)).items[0];
    ok(await leader.post(`/exceptions/${ex.id}/decide`, { approve: true, reason: "Xác nhận giao nhầm" }));
  });

  it("xem trước đúng ví dụ hợp đồng API: gói 12 điểm", async () => {
    const p = ok(await mHc.post("/tasks/preview", task()));
    expect([Number(p.jobSnapshot.basePoints), Number(p.totalAssignedPoints), Number(p.assignments[0].assignedPoints)]).toEqual([8, 12, 12]);
  });

  it("UAT-WEEK-01 giao cho người ngoài phạm vi bị từ chối và không tăng số việc", async () => {
    const before = ok(await leader.get("/tasks")).total;
    expect((await mHc.post("/tasks", task({ assignees: [{ employeeId: bv.employeeId }] }))).status).toBe(403);
    expect(code(await mLt.post("/tasks", task()))).toBe("403 DEPARTMENT_SCOPE_DENIED");
    expect(ok(await leader.get("/tasks")).total).toBe(before);
  });

  it("UAT-KPI-08/11 Q ngoài chính sách, tỷ phần sai, ngày sai bị chặn", async () => {
    expect(code(await mHc.post("/tasks", task({ scaleFactor: "3" })))).toBe("422 SCALE_INVALID");
    const two = (x: string, y: string) => [{ employeeId: a.employeeId, allocationShare: x }, { employeeId: b.employeeId, allocationShare: y }];
    expect(code(await mHc.post("/tasks", task({ assignees: two("0.6", "0.6") })))).toBe("422 INVALID_ALLOCATION");
    expect(code(await mHc.post("/tasks", task({ assignees: two("0.6", "0.4") })))).toBe("422 CUSTOM_SHARE_DISABLED");
    expect(code(await mHc.post("/tasks", task({ dueAt: "2027-01-03T17:00:00+07:00" })))).toBe("422 INVALID_DATES");
    expect(code(await mHc.post("/tasks", task({ unitQuantity: "0" })))).toBe("422 UNITS_INVALID");
  });

  it("kế hoạch tuần: nháp → trùng ca bị chặn → công bố → nhân viên thấy việc; sao chép không kéo theo kết quả", async () => {
    const body = (who: Actor, scopeKey: string) => task({ departmentCode: "LT", jobCode: "LET.01", unitQuantity: "5", scaleFactor: "1", title: `Trực quầy ${scopeKey}`, scopeKey, assignees: [{ employeeId: who.employeeId }] });
    const r = ok(await mLt.post("/tasks", body(lt1, "Ca sáng")));
    // UAT-WEEK-02
    expect(code(await mLt.post("/tasks", body(lt1, "ca sáng ")))).toBe("409 DUPLICATE_SHIFT_ASSIGNMENT");
    expect(code(await mLt.post("/tasks", body(lt2, "Ca sáng")))).toBe("409 DUPLICATE_SCOPE");
    ok(await mLt.post("/tasks", body(lt2, "Ca chiều")));
    expect(ok(await lt1.get(`/me/tasks?weekStart=${WEEK}`)).items.filter((t: { jobCode: string }) => t.jobCode === "LET.01")).toHaveLength(0);
    ok(await mLt.post(`/work-plans/${r.workPlanId}/publish`));
    expect(code(await mLt.post(`/work-plans/${r.workPlanId}/publish`))).toBe("409 PLAN_PUBLISHED");
    const mine = ok(await lt1.get(`/me/tasks?weekStart=${WEEK}`)).items.filter((t: { jobCode: string }) => t.jobCode === "LET.01");
    expect(mine).toHaveLength(1);
    // UAT-KPI-09: 5 ca = 5 đơn vị, 30 điểm
    expect(Number(mine[0].assignments[0].assignedPoints)).toBe(30);
    const c = ok(await mLt.post(`/work-plans/${r.workPlanId}/clone`, { weekStart: "2027-01-11" }));
    expect(c.created).toBe(2);
    const plan = ok(await mLt.get(`/work-plans/${c.id}`));
    expect(plan.status).toBe("DRAFT");
    expect(plan.tasks.every((t: { assignments: { status: string; rate: string | null }[] }) => t.assignments.every((x) => x.status === "CHUA_THUC_HIEN" && x.rate === null))).toBe(true);
    // Xóa kế hoạch: chỉ kế hoạch nháp rỗng, đúng người lập kế hoạch của bộ phận
    expect(code(await mLt.del(`/work-plans/${c.id}`))).toBe("409 PLAN_NOT_EMPTY");
    for (const t of plan.tasks) ok(await mLt.del(`/tasks/${t.id}/draft`));
    expect(code(await mLt.del(`/work-plans/${r.workPlanId}`))).toBe("409 PLAN_PUBLISHED");
    expect((await lt1.del(`/work-plans/${c.id}`)).status).toBe(403);
    expect(code(await mHc.del(`/work-plans/${c.id}`))).toBe("404 NOT_FOUND");
    ok(await mLt.del(`/work-plans/${c.id}`));
    expect((await mLt.get(`/work-plans/${c.id}`)).status).toBe(404);
  });

  it("UAT-FR-025 sinh việc từ mẫu hai lần không trùng", async () => {
    ok(await mHc.post("/work-templates", { departmentId: dept.HC, jobCode: "HC03.01", title: "Hỗ trợ hồ sơ", expectedOutput: "Hồ sơ đầy đủ", unitQuantity: "1", startWeekday: 1, dueWeekday: 5, assigneeIds: [a.employeeId] }));
    const gen = () => mHc.post("/work-templates/generate", { departmentId: dept.HC, weekStart: "2027-02-01" });
    expect(ok(await gen())).toMatchObject({ created: 1, alreadyExists: 0 });
    expect(ok(await gen())).toMatchObject({ created: 0, alreadyExists: 1 });
  });
});

describe("Thực hiện và nghiệm thu", () => {
  let t1: Awaited<ReturnType<typeof assign>>;

  it("UAT-REV-01/KPI-01 nộp chưa có điểm; nghiệm thu 70% của 12 = 8,4; không duyệt hai lần", async () => {
    t1 = await assign(mHc, { evidenceRequired: true });
    const id = t1.asg[0]!.id;
    expect(code(await a.post(`/me/tasks/${id}/submit`, { completionNote: "Đã xong việc" }))).toBe("409 INVALID_TRANSITION");
    ok(await a.post(`/me/tasks/${id}/acknowledge`));
    ok(await a.post(`/me/tasks/${id}/progress`, { status: "DANG_THUC_HIEN", percent: 50 }));
    expect(code(await a.post(`/me/tasks/${id}/progress`, { status: "DA_NGHIEM_THU" }))).toBe("409 INVALID_TRANSITION");
    expect(code(await a.post(`/me/tasks/${id}/submit`, { completionNote: "Đã xong việc" }))).toBe("422 EVIDENCE_REQUIRED");

    // Minh chứng: kiểm tra loại thật, dung lượng và quyền tải
    expect(code(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "virus.exe", byteSize: 10 }))).toBe("422 FILE_TYPE_NOT_ALLOWED");
    // Ảnh tối đa 512 KB; tài liệu vẫn tối đa 10 MB
    expect(code(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "anh.JPG", byteSize: 512 * 1024 + 1 }))).toBe("422 IMAGE_TOO_LARGE");
    expect(ok(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "anh.png", byteSize: 512 * 1024 })).maxBytes).toBe(512 * 1024);
    expect(ok(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "bao-cao.pdf", byteSize: 2 * 1024 * 1024 })).maxBytes).toBe(10 * 1024 * 1024);
    const fake = new TextEncoder().encode("khong phai png");
    const bad = ok(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "gia.png", byteSize: fake.length }));
    ok(await call(a.token, "PUT", `/evidence/${bad.id}/content`, fake));
    expect(code(await a.post("/evidence/complete", { id: bad.id }))).toBe("422 FILE_CONTENT_MISMATCH");
    const pdf = new TextEncoder().encode("%PDF-1.4 minh chung");
    const up = ok(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "Kịch bản.pdf", byteSize: pdf.length }));
    ok(await call(a.token, "PUT", `/evidence/${up.id}/content`, pdf));
    ok(await a.post("/evidence/complete", { id: up.id }));
    const file = await mHc.get(`/evidence/${up.id}/download`);
    expect(new Uint8Array(await file.raw.arrayBuffer())).toEqual(pdf);
    // UAT-SEC-04
    for (const x of [b, bv, mLt]) expect(code(await x.get(`/evidence/${up.id}/download`))).toBe("403 EVIDENCE_ACCESS_DENIED");

    ok(await a.post(`/me/tasks/${id}/submit`, { completionNote: "Đã hoàn thành kịch bản" }));
    expect(row(await preview(mHc, "HC"), a).awardedPoints).toBe("0.000000");
    expect(code(await a.post("/evidence/upload-intent", { assignmentId: id, fileName: "x.pdf", byteSize: 9 }))).toBe("409 SUBMISSION_LOCKED");

    // UAT-SEC-03 và R ngoài chính sách
    expect(code(await a.post(`/reviews/${id}`, { outcome: "ACCEPT", acceptanceRate: "1" }))).toBe("403 PERMISSION_DENIED");
    expect(code(await mLt.post(`/reviews/${id}`, { outcome: "ACCEPT", acceptanceRate: "1" }))).toBe("404 NOT_FOUND");
    expect(code(await mHc.post(`/reviews/${id}`, { outcome: "ACCEPT", acceptanceRate: "0.6", comment: "Ngoài mức quy định" }))).toBe("422 ACCEPTANCE_RATE_INVALID");
    expect(code(await mHc.post(`/reviews/${id}`, { outcome: "ACCEPT", acceptanceRate: "0.7" }))).toBe("422 REASON_REQUIRED");

    // Trả lại, nộp lại, nghiệm thu
    ok(await mHc.post(`/reviews/${id}/return`, { reason: "Bổ sung phân bổ thời lượng" }));
    ok(await a.post(`/me/tasks/${id}/submit`, { completionNote: "Đã bổ sung thời lượng" }));
    const key = { "Idempotency-Key": "duyet-1" };
    const body = { outcome: "ACCEPT", acceptanceRate: "0.7", comment: "Cần cải thiện phân bổ thời lượng" };
    const r1 = ok(await mHc.post(`/reviews/${id}`, body, key));
    expect(Number(r1.awardedPoints)).toBe(8.4);
    // UAT-KPI-10: cùng khóa trả lại đúng kết quả cũ; khóa cũ với nội dung khác bị từ chối; không khóa thì sai trạng thái
    expect(ok(await mHc.post(`/reviews/${id}`, body, key)).reviewId).toBe(r1.reviewId);
    expect(code(await mHc.post(`/reviews/${id}`, { ...body, acceptanceRate: "1" }, key))).toBe("409 IDEMPOTENCY_CONFLICT");
    expect(code(await mHc.post(`/reviews/${id}`, body))).toBe("409 INVALID_TRANSITION");
    expect(Number(row(await preview(mHc, "HC"), a).awardedPoints)).toBe(8.4);
  });

  it("UAT-KPI-02 gói 20 điểm chia hai người: đạt 10 và 7, tổng gói không nhân đôi", async () => {
    const t = await assign(mHc, { jobCode: "SK.01", title: "Hội nghị", scaleFactor: "2", assignees: [{ employeeId: a.employeeId }, { employeeId: b.employeeId }] });
    expect([Number(t.detail.totalPoints), ...t.asg.map((x) => Number(x.assignedPoints))]).toEqual([20, 10, 10]);
    const of = (who: Actor) => t.asg.find((x) => x.employeeId === who.employeeId)!.id;
    expect(Number((await finish(a, mHc, of(a), "1")).awardedPoints)).toBe(10);
    expect(ok(await mHc.get(`/tasks/${t.id}`)).status).not.toBe("DA_NGHIEM_THU");
    expect(Number((await finish(b, mHc, of(b), "0.7")).awardedPoints)).toBe(7);
    expect(ok(await mHc.get(`/tasks/${t.id}`)).status).toBe("DA_NGHIEM_THU");
  });

  it("UAT-CAT-03 đổi độ khó: gói cũ giữ điểm, gói tháng sau dùng phiên bản mới", async () => {
    ok(await admin.patch("/catalog/SK.02", { changes: { complexity: 3 }, changeReason: "Đánh giá lại độ khó" }));
    ok(await leader.post("/catalog/SK.02/approve", { effectiveMonth: "2027-02" }));
    expect(Number(ok(await mHc.get(`/tasks/${t1.id}`)).totalPoints)).toBe(12);
    const p = ok(await mHc.post("/tasks/preview", task({ workWeekStart: "2027-02-08", startAt: "2027-02-08T08:00:00+07:00", dueAt: "2027-02-12T17:00:00+07:00" })));
    expect(p.jobSnapshot).toMatchObject({ complexity: 3, versionNo: 3 });
    expect(Number(p.totalAssignedPoints)).toBe(9);
  });

  it("CSDL chặn sửa/xóa kết quả nghiệm thu và nhật ký kể cả khi bỏ qua ứng dụng", async () => {
    const db = getDb();
    for (const q of [sql`UPDATE task_reviews SET awarded_points_snapshot = 99`, sql`DELETE FROM audit_events`, sql`UPDATE work_packages SET total_points_snapshot = 99 WHERE id = ${t1.id}`]) await expect(db.execute(q)).rejects.toThrow();
  });
});

describe("Khiếu nại, ngoại lệ, điều chỉnh", () => {
  let appealId: string;
  const asgOf = async (who: Actor, jobCode: string) => ok(await who.get(`/me/tasks?month=${MONTH}`)).items.find((t: { jobCode: string }) => t.jobCode === jobCode).assignments[0].id as string;

  it("UAT-REV-02 khiếu nại mở chặn kỳ; người khác không thấy; phụ trách không tự quyết", async () => {
    const id = await asgOf(a, "SK.02");
    expect(code(await b.post("/appeals", { assignmentId: id, reason: "Không phải việc của tôi" }))).toBe("404 NOT_FOUND");
    const r = ok(await a.post("/appeals", { assignmentId: id, reason: "Đã bổ sung đầy đủ thời lượng" }));
    appealId = r.id;
    expect(r.code).toMatch(/^KN-\d{4}-\d{4}$/);
    expect(code(await a.post("/appeals", { assignmentId: id, reason: "Gửi lại lần nữa xem sao" }))).toBe("409 APPEAL_EXISTS");
    expect(ok(await b.get("/appeals")).total).toBe(0);
    expect((await b.get(`/appeals/${appealId}`)).status).toBe(404);
    expect((await mLt.get(`/appeals/${appealId}`)).status).toBe(404);
    expect(code(await mHc.post(`/appeals/${appealId}/decide`, { outcome: "DECIDED", newRate: "1", reason: "Tự quyết định" }))).toBe("403 PERMISSION_DENIED");
    const p = await preview(mHc, "HC");
    expect(p.blockers.some((x: { code: string }) => x.code === "OPEN_APPEAL")).toBe(true);
    expect(row(p, a).grade).toBeNull();
  });

  it("UAT-KPI-06 thiếu việc khách quan: yêu cầu ngoại lệ, không tự xếp C", async () => {
    await setTarget(mHc, a.employeeId!, "22");
    await setTarget(mHc, b.employeeId!, "90");
    const p = await preview(mHc, "HC");
    expect(row(p, b).grade).toBeNull();
    expect(p.blockers.some((x: { code: string; employeeId: string }) => x.code === "WORKLOAD_BELOW_TARGET" && x.employeeId === b.employeeId)).toBe(true);
    const ex = ok(await mHc.post("/exceptions", { employeeId: b.employeeId, performanceMonth: MONTH, exceptionType: "WORKLOAD_SHORTAGE", reason: "Không đủ khối lượng giao trong tháng" }));
    expect(code(await mHc.post(`/exceptions/${ex.id}/decide`, { approve: true, reason: "Phụ trách tự duyệt" }))).toBe("403 PERMISSION_DENIED");
    ok(await leader.post(`/exceptions/${ex.id}/decide`, { approve: true, resolution: "ADJUST_TARGET", newTarget: "10", reason: "Xác minh thiếu việc khách quan" }));
    const q = row(await preview(mHc, "HC"), b);
    expect([Number(q.target), Number(q.assignedPoints)]).toEqual([10, 10]);
    expect(q.grade).toBe("C"); // 7/10 = 70%
    const history = ok(await mHc.get(`/kpi/targets?month=${MONTH}`)).items.find((x: { id: string }) => x.id === b.employeeId).history;
    expect(history.map((h: { approvalState: string }) => h.approvalState)).toEqual(["APPROVED", "RETIRED"]);
  });

  it("không trừ điểm hai lần cho cùng lỗi; điều chỉnh phải được lãnh đạo duyệt mới tính", async () => {
    const id = await asgOf(b, "SK.01");
    const base = { employeeId: b.employeeId, performanceMonth: MONTH, reason: "Lý do điều chỉnh điểm", sourceRef: "Biên bản 01" };
    expect(code(await mHc.post("/adjustments", { ...base, adjustmentKind: "PENALTY", amount: "5", sourceAssignmentId: id }))).toBe("409 DOUBLE_PENALTY");
    const bonus = ok(await mHc.post("/adjustments", { ...base, adjustmentKind: "BONUS", amount: "20" }));
    expect(Number(row(await preview(mHc, "HC"), b).kpi)).toBe(70);
    expect(ok(await b.get("/adjustments")).total).toBe(0);
    ok(await leader.post(`/adjustments/${bonus.id}/approve`));
    const r = row(await preview(mHc, "HC"), b);
    expect([Number(r.bonus), Number(r.kpi), r.grade]).toEqual([10, 80, "B"]); // thưởng 20 bị giới hạn còn 10
  });

  it("UAT-REV-03 còn khiếu nại mở thì không khóa được", async () => {
    const rep = ok(await mHc.post("/monthly/reports", { departmentId: dept.HC, month: MONTH, managerNote: "Đề nghị duyệt" }));
    ok(await mHc.post(`/monthly/reports/${rep.id}/submit`));
    const p = await preview(leader, "HC");
    const r = await leader.post(`/monthly/reports/${rep.id}/approve-lock`, { expectedHash: p.hash });
    expect(code(r)).toBe("409 MONTH_NOT_READY");
    expect(r.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ employeeCode: "T-HC1", reason: "OPEN_APPEAL" })]));
    // Đã trình duyệt: phụ trách không thay đổi được dữ liệu kỳ
    expect(code(await mHc.post("/tasks", task({ adHocReason: "Thêm việc sau khi trình", title: "Việc thêm", scopeKey: "Sự kiện khác" })))).toBe("409 PERIOD_SUBMITTED");
  });

  it("lãnh đạo quyết định khiếu nại: tạo bản nghiệm thu mới, giữ bản cũ", async () => {
    ok(await mHc.patch(`/appeals/${appealId}`, { action: "RESPOND", text: "Giải trình của phụ trách" }));
    ok(await a.post(`/appeals/${appealId}/escalate`, { reason: "Chưa đồng ý với giải trình" }));
    const r = ok(await leader.post(`/appeals/${appealId}/decide`, { outcome: "DECIDED", newRate: "1", reason: "Chấp nhận căn cứ của nhân viên" }));
    expect(Number(r.awardedPoints)).toBe(12);
    const t = ok(await a.get(`/tasks/${ok(await a.get(`/me/tasks?month=${MONTH}`)).items.find((x: { jobCode: string }) => x.jobCode === "SK.02").id}`));
    expect(t.reviews.filter((x: { outcome: string }) => x.outcome === "ACCEPT").map((x: { acceptanceRate: string }) => Number(x.acceptanceRate))).toEqual([1, 0.7]);
  });
});

describe("Khóa kỳ và báo cáo", () => {
  let reportId: string;
  let first: string;

  it("UAT-REP-03 chưa khóa: không xuất bản chính thức", async () => {
    reportId = ok(await mHc.get(`/monthly/reports?month=${MONTH}`)).items[0].id;
    expect(code(await mHc.get(`/monthly/reports/${reportId}/export?format=pdf`))).toBe("409 REPORT_NOT_LOCKED");
  });

  it("trả lại → chỉnh → trình lại → khóa; duyệt trên số liệu cũ bị từ chối", async () => {
    ok(await leader.post(`/monthly/reports/${reportId}/return`, { reason: "Bổ sung nhận xét" }));
    ok(await mHc.patch(`/monthly/reports/${reportId}`, { managerNote: "Đã bổ sung nhận xét", employeeNotes: { [a.employeeId!]: "Hoàn thành tốt" } }));
    ok(await mHc.post(`/monthly/reports/${reportId}/submit`));
    expect(code(await mHc.post(`/monthly/reports/${reportId}/approve-lock`, { expectedHash: "0".repeat(64) }))).toBe("403 PERMISSION_DENIED");
    expect(code(await leader.post(`/monthly/reports/${reportId}/approve-lock`, { expectedHash: "0".repeat(64) }))).toBe("409 STALE_VERSION");
    const p = await preview(leader, "HC");
    expect(p.blockers).toEqual([]);
    const r = row(p, a);
    expect([Number(r.assignedPoints), Number(r.awardedPoints), Number(r.kpi), r.grade]).toEqual([22, 22, 100, "A"]);
    const locked = ok(await leader.post(`/monthly/reports/${reportId}/approve-lock`, { expectedHash: p.hash, note: "Đồng ý" }));
    expect(locked).toMatchObject({ reportCode: "KPI-202701-HC-v01", status: "LOCKED" });
  });

  it("UAT-REP-02 PDF, XLSX, CSV cùng mã băm, có người duyệt, không có dữ liệu cá nhân", async () => {
    const rep = ok(await leader.get(`/monthly/reports/${reportId}`));
    const pdf = await leader.get(`/monthly/reports/${reportId}/export?format=pdf`);
    const bytes = Buffer.from(await pdf.raw.arrayBuffer());
    expect(pdf.status).toBe(200);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // Xuất lại cho đúng tệp đã phát hành
    const again = await leader.get(`/monthly/reports/${reportId}/export?format=pdf`);
    expect(again.raw.headers.get("x-file-sha256")).toBe(pdf.raw.headers.get("x-file-sha256"));

    const csv = await mHc.get(`/monthly/reports/${reportId}/export?format=csv`);
    const text = await csv.raw.text();
    const rows = parseCsv(text);
    expect(Object.keys(rows[0]!)).toEqual(["employee_code", "full_name", "department_code", "position", "month", "target_points", "assigned_points", "awarded_points", "bonus_kpi_points", "penalty_kpi_points", "kpi_score", "grade", "report_version", "approved_by", "approved_at", "report_sha256"]);
    expect(rows.find((r) => r.employee_code === "T-HC1")).toMatchObject({ awarded_points: "22", kpi_score: "100", grade: "A", approved_by: "Lãnh đạo Test", report_sha256: rep.sha256 });

    const xlsx = await leader.get(`/monthly/reports/${reportId}/export?format=xlsx`);
    const zip = await JSZip.loadAsync(await xlsx.raw.arrayBuffer());
    const wb = await zip.file("xl/workbook.xml")!.async("string");
    for (const s of ["Tong_hop", "Chi_tiet", "Tham_so_phien_ban", "Ngoai_le"]) expect(wb).toContain(`name="${s}"`);
    expect(await zip.file("xl/sharedStrings.xml")!.async("string")).toContain(rep.sha256);
    expect((await mLt.get(`/monthly/reports/${reportId}/export?format=csv`)).status).toBe(404);
  });

  it("kỳ đã khóa từ chối mọi thay đổi", async () => {
    expect(code(await mHc.post("/tasks", task({ adHocReason: "Thêm việc sau khóa", title: "Việc thêm", scopeKey: "Sự kiện khác" })))).toBe("409 PERIOD_LOCKED");
    expect(code(await leader.put(`/kpi/targets/${a.employeeId}/${MONTH}`, { monthlyPoints: "10", reason: "Đổi sau khóa" }))).toBe("409 PERIOD_LOCKED");
    expect(code(await leader.post("/adjustments", { employeeId: a.employeeId, performanceMonth: MONTH, adjustmentKind: "BONUS", amount: "1", reason: "Thưởng sau khóa kỳ", sourceRef: "Biên bản" }))).toBe("409 PERIOD_LOCKED");
    await expect(getDb().execute(sql`UPDATE monthly_report_versions SET report_payload = '{}' WHERE id = ${reportId}`)).rejects.toThrow();
  });

  it("UAT-REP-05 ngưỡng 90/80 cho kỳ sau không đổi kỳ đã khóa", async () => {
    const body = { name: "Ngưỡng 90/80", effectiveFromMonth: "2027-02", aMin: "90", bMin: "80", bonusCap: "10", penaltyCap: "15", note: "Điều chỉnh sau tháng đầu" };
    expect(code(await leader.post("/kpi/policies", { ...body, bMin: "90" }))).toBe("422 GRADE_THRESHOLDS_OVERLAP");
    const p = ok(await leader.post("/kpi/policies", body));
    expect(code(await leader.post(`/kpi/policies/${p.id}/approve`, { effectiveMonth: MONTH }))).toBe("409 PERIOD_LOCKED");
    ok(await leader.post(`/kpi/policies/${p.id}/approve`, {}));
    expect(ok(await leader.get(`/monthly/reports/${reportId}`)).sheet.policy.aMin).toBe("95.0000");
    expect(Number((await preview(mHc, "HC", "2027-02")).policy.aMin)).toBe(90);
    // Từ kỳ mới, mã kế thừa phải được lãnh đạo duyệt lại theo quy tắc 7 nhóm
    ok(await leader.post("/catalog/SK.01/approve", { effectiveMonth: "2027-02" }));
  });

  it("nhân viên xem đúng kết quả đã khóa và khiếu nại kết quả tháng", async () => {
    const k = ok(await b.get(`/me/kpi?month=${MONTH}`));
    expect(k).toMatchObject({ isOfficial: true, reportCode: "KPI-202701-HC-v01" });
    expect(k.row).toMatchObject({ grade: "B", employeeCode: "T-HC2" });
    expect(JSON.stringify(k)).not.toContain("T-HC1");
    const ap = ok(await b.post("/appeals", { monthlyScoreId: k.scoreId, reason: "Đề nghị xem lại mức mục tiêu tháng" }));
    ok(await leader.post(`/appeals/${ap.id}/decide`, { outcome: "REJECTED", reason: "Mục tiêu đã điều chỉnh đúng" }));
  });

  it("UAT-REP-04 hiệu chỉnh sau khóa: bản N+1, bản cũ giữ nguyên và ghi vết", async () => {
    first = ok(await leader.get(`/monthly/reports/${reportId}`)).sha256;
    expect(code(await mHc.post(`/monthly/reports/${reportId}/revision`, { reason: "Phụ trách tự mở khóa" }))).toBe("403 PERMISSION_DENIED");
    const rev = ok(await leader.post(`/monthly/reports/${reportId}/revision`, { reason: "Bổ sung điểm cộng đã có biên bản" }));
    expect(rev.reportCode).toBe("KPI-202701-HC-v02");
    // Bản cũ vẫn hiện hành cho tới khi bản mới khóa
    expect((await leader.get(`/monthly/reports/${reportId}/export?format=csv`)).status).toBe(200);
    const adj = ok(await mHc.post("/adjustments", { employeeId: a.employeeId, performanceMonth: MONTH, adjustmentKind: "BONUS", amount: "5", reason: "Sáng kiến được công nhận", sourceRef: "Biên bản 02" }));
    ok(await leader.post(`/adjustments/${adj.id}/approve`));
    ok(await mHc.post(`/monthly/reports/${rev.id}/submit`));
    const p = await preview(leader, "HC");
    ok(await leader.post(`/monthly/reports/${rev.id}/approve-lock`, { expectedHash: p.hash }));
    const old = ok(await leader.get(`/monthly/reports/${reportId}`));
    expect(old).toMatchObject({ status: "SUPERSEDED", sha256: first });
    expect(Number(row(old.sheet, a).kpi)).toBe(100);
    expect(Number(row(ok(await leader.get(`/monthly/reports/${rev.id}`)).sheet, a).kpi)).toBe(105);
    // Bản bị thay thế vẫn tải lại được, nội dung không đổi
    expect((await leader.get(`/monthly/reports/${reportId}/export?format=pdf`)).status).toBe(200);
    const log = ok(await leader.get(`/audit-events?entity=monthly_report&action=OPEN_REVISION`));
    expect(log.items[0]).toMatchObject({ reason: "Bổ sung điểm cộng đã có biên bản" });
  });

  it("UAT-REP-01/KPI-05 thiếu mục tiêu: 409 nêu đúng người", async () => {
    const rep = ok(await mLt.post("/monthly/reports", { departmentId: dept.LT, month: MONTH }));
    ok(await mLt.post(`/monthly/reports/${rep.id}/submit`));
    const p = await preview(leader, "LT");
    const r = await leader.post(`/monthly/reports/${rep.id}/approve-lock`, { expectedHash: p.hash });
    expect(code(r)).toBe("409 MONTH_NOT_READY");
    expect(r.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ employeeCode: "T-LT1", reason: "TARGET_NOT_APPROVED" }), expect.objectContaining({ reason: "TASK_NOT_REVIEWED" })]));
  });

  it("hủy do nhân viên không thực hiện giữ điểm giao, ghi 0 điểm đạt", async () => {
    const t = await assign(mHc, { workWeekStart: "2027-02-08", jobCode: "SK.01", scaleFactor: "1", startAt: "2027-02-08T08:00:00+07:00", dueAt: "2027-02-12T17:00:00+07:00" });
    ok(await mHc.del(`/tasks/${t.id}`, { kind: "EMPLOYEE_FAULT", reason: "Không thực hiện, không báo cáo" }));
    const r = row(await preview(mHc, "HC", "2027-02"), a);
    expect([Number(r.assignedPoints), Number(r.awardedPoints)]).toEqual([10, 0]);
    expect(code(await a.post(`/me/tasks/${t.asg[0]!.id}/progress`, { status: "DANG_THUC_HIEN" }))).toBe("409 INVALID_TRANSITION");
  });

  it("đổi hạn phải có lý do và lưu lịch sử", async () => {
    const t = await assign(mHc, { workWeekStart: "2027-02-15", scaleFactor: "1", startAt: "2027-02-15T08:00:00+07:00", dueAt: "2027-02-19T17:00:00+07:00" });
    expect((await mHc.post(`/tasks/${t.id}/deadline`, { dueAt: "2027-02-20T17:00:00+07:00", reason: "" })).status).toBe(400);
    ok(await mHc.post(`/tasks/${t.id}/deadline`, { dueAt: "2027-03-02T17:00:00+07:00", reason: "Chờ đối tác xác nhận" }));
    const h = ok(await a.get("/history?kind=DEADLINE")).items;
    expect(h[0]).toMatchObject({ note: "Chờ đối tác xác nhận", month: "2027-03" });
  });

  it("UAT-FR-027/028/049 vướng mắc, tạm dừng, quá hạn và thông báo đúng người", async () => {
    const t = await assign(mHc, { workWeekStart: "2027-02-22", scaleFactor: "1", title: "Việc kiểm thử tạm dừng", startAt: "2027-02-22T08:00:00+07:00", dueAt: "2027-02-26T17:00:00+07:00" });
    const id = t.asg[0]!.id;
    const inbox = async (who: Actor) => JSON.stringify(ok(await who.get("/notifications")).items);
    expect(await inbox(a)).toContain(t.id);
    for (const x of [b, bv]) expect(await inbox(x)).not.toContain(t.id);

    ok(await a.post(`/me/tasks/${id}/progress`, { status: "DANG_THUC_HIEN" }));
    expect(code(await a.post(`/me/tasks/${id}/progress`, { status: "CHO_XU_LY" }))).toBe("422 REASON_REQUIRED");
    ok(await a.post(`/me/tasks/${id}/progress`, { status: "CHO_XU_LY", note: "Chờ phòng họp sửa xong" }));
    expect(await inbox(mHc)).toContain(t.id);
    expect(await inbox(mLt)).not.toContain(t.id);
    expect(code(await a.post(`/me/tasks/${id}/progress`, { status: "TAM_DUNG", note: "Tự tạm dừng" }))).toBe("409 INVALID_TRANSITION");
    expect(code(await mHc.post(`/tasks/${t.id}/progress`, { assignmentId: id, status: "TAM_DUNG", note: "Tạm dừng chờ sửa" }))).toBe("422 REVIEW_DATE_REQUIRED");
    ok(await mHc.post(`/tasks/${t.id}/progress`, { assignmentId: id, status: "TAM_DUNG", note: "Tạm dừng chờ sửa", pauseReviewDate: "2027-02-25" }));
    expect(code(await a.post(`/me/tasks/${id}/submit`, { completionNote: "Đã hoàn thành" }))).toBe("409 INVALID_TRANSITION");

    const late = async (who: Actor) => ok(await who.get("/tasks?overdue=1")).items.map((x: { id: string }) => x.id);
    expect(await late(mHc)).not.toContain(t.id);
    await getDb().execute(sql`UPDATE work_packages SET start_at = now() - interval '3 days', due_at = now() - interval '1 day' WHERE id = ${t.id}`);
    expect(await late(mHc)).toContain(t.id);
    ok(await mHc.post(`/tasks/${t.id}/progress`, { assignmentId: id, status: "DANG_THUC_HIEN", note: "Đã sửa xong, làm tiếp" }));
    const kinds = ok(await a.get("/history?month=2027-02&kind=STATUS&q=tạm dừng")).items.map((h: { newStatus: string }) => h.newStatus);
    expect(kinds).toEqual(["DANG_THUC_HIEN", "TAM_DUNG", "CHO_XU_LY", "DANG_THUC_HIEN"]);
  });

  it("dashboard và báo cáo quản trị theo phạm vi", async () => {
    const d = ok(await leader.get(`/dashboard/summary?month=${MONTH}`));
    expect(d.management.departments).toHaveLength(7);
    expect(d.management.departments.find((x: { departmentCode: string }) => x.departmentCode === "HC").grades).toEqual({ A: 1, B: 1, C: 0 });
    expect(d.management.departments.find((x: { departmentCode: string }) => x.departmentCode === "LT").grades).toBeNull();
    const m = ok(await mLt.get(`/dashboard/summary?month=${MONTH}`));
    expect(m.management.departments.map((x: { departmentCode: string }) => x.departmentCode)).toEqual(["LT"]);
    const e = ok(await a.get(`/dashboard/summary?month=${MONTH}`));
    expect([e.management, e.admin]).toEqual([null, null]);
    expect(e.personal).toMatchObject({ isOfficial: true, grade: "A" });
    for (const kind of ["weekly-progress", "monthly-kpi", "grades", "overdue", "pending-reviews", "appeals"])
      for (const format of ["json", "pdf", "xlsx", "csv"]) expect((await leader.get(`/reports?kind=${kind}&month=${MONTH}&weekStart=${WEEK}&format=${format}`)).status, `${kind}/${format}`).toBe(200);
    expect((await a.get("/reports?kind=grades")).status).toBe(403);
    expect((await mLt.get(`/reports?kind=grades&departmentId=${dept.HC}`)).status).toBe(403);
  });
});
