/** Đăng nhập, quản trị tài khoản, phân quyền API, nhập dữ liệu. */
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db";
import { auditEvents, employees, jobs, jobVersions, users } from "@/db/schema";
import { sessionCookieName } from "@/server/session";
import { seedReference } from "@/server/seed";
import { Actor, actor, call, code, ok } from "./helpers";

let admin: Actor, leader: Actor, mLt: Actor, lt: Actor, bv: Actor;
const dept: Record<string, string> = {};
const tokenOf = (url: string) => url.split("#token=")[1]!;
const login = (name: string, password: string, headers?: Record<string, string>) => call(null, "POST", "/auth/login", { login: name, password }, headers);
const cookieOf = (r: Response) => r.headers.get("set-cookie")!;

beforeAll(async () => {
  await seedReference({ withEmployees: false });
  admin = await actor(["SYSTEM_ADMIN"]);
  leader = await actor(["COMPANY_LEADER"]);
  mLt = await actor(["DEPARTMENT_MANAGER"], { depts: ["LT"] });
  for (const d of ok(await admin.get("/departments")).items) dept[d.code] = d.id;
  ok(await admin.patch(`/departments/${dept.LT}`, { positions: ["Lễ tân"] }));
  ok(await admin.patch(`/departments/${dept.BV}`, { positions: ["Bảo vệ"] }));
  const staff = async (c: string, d: string, jobTitle: string) =>
    actor(["EMPLOYEE"], { employeeId: ok(await admin.post("/employees", { employeeCode: c, fullName: `Người ${c}`, jobTitle, departmentId: dept[d], phone: "0900000001" })).id });
  lt = await staff("Q-LT1", "LT", "Lễ tân");
  bv = await staff("Q-BV1", "BV", "Bảo vệ");
});
afterAll(closeDb);

describe("Dữ liệu nguồn", () => {
  it("UAT-INF-02 nạp hai lần vẫn đúng 7 nhóm, 89 mã; chỉ mã HC03.05 do chủ doanh nghiệp quyết định là được duyệt sẵn", async () => {
    const r = await seedReference({ withEmployees: false });
    expect(r.added).toMatchObject({ departments: 0, jobs: 0, policies: 0, reviews: 0 });
    expect(r.total).toMatchObject({ departments: 7, jobs: 89, kpi7Jobs: 1 });
    const db = getDb();
    const v1 = await db.select({ s: jobVersions.sourceStatus, v: jobVersions.versionNo }).from(jobVersions).innerJoin(jobs, eq(jobs.id, jobVersions.jobId)).where(eq(jobVersions.versionNo, 1));
    expect(v1).toHaveLength(89);
    expect(v1.filter((x) => x.s?.startsWith("ĐÃ CHỐT TRƯỚC"))).toHaveLength(26);
  });
});

describe("Đăng nhập và mật khẩu", () => {
  const pw = "MatKhau-2027";
  let userId: string;

  it("tạo tài khoản → kích hoạt một lần → đăng nhập → đổi mật khẩu hủy phiên khác → đăng xuất", async () => {
    const u = ok(await admin.post("/admin/users", { login: "QL.Test", displayName: "Quản lý Test", roles: ["DEPARTMENT_MANAGER"], departmentIds: [dept.LT] }));
    userId = u.id;
    expect(code(await admin.post("/admin/users", { login: "ql.test", displayName: "Trùng", roles: ["COMPANY_LEADER"] }))).toBe("409 DUPLICATE_LOGIN");
    expect(code(await login("ql.test", pw))).toBe("401 INVALID_CREDENTIALS");
    const token = tokenOf(u.activationUrl);
    expect(code(await call(null, "POST", "/auth/reset-password", { token, newPassword: "ngan1" }))).toBe("422 WEAK_PASSWORD");
    ok(await call(null, "POST", "/auth/reset-password", { token, newPassword: pw }));
    expect(code(await call(null, "POST", "/auth/reset-password", { token, newPassword: pw }))).toBe("422 INVALID_TOKEN");

    const [s1, s2] = [await login("ql.test", pw), await login("QL.TEST", pw)];
    ok(s1);
    const c = cookieOf(s1.raw);
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/SameSite=Lax/);
    const t1 = c.split(";")[0]!.replace(`${sessionCookieName()}=`, "");
    const t2 = cookieOf(s2.raw).split(";")[0]!.replace(`${sessionCookieName()}=`, "");
    const me = ok(await call(t1, "GET", "/auth/me"));
    expect(me.scopes.map((x: { code: string }) => x.code)).toEqual(["LT"]);
    expect(JSON.stringify(me)).not.toMatch(/hash|argon/i);

    expect(code(await call(t1, "POST", "/auth/change-password", { currentPassword: "sai-mat-khau1", newPassword: "MatKhauMoi-2027" }))).toBe("422 WRONG_PASSWORD");
    ok(await call(t1, "POST", "/auth/change-password", { currentPassword: pw, newPassword: "MatKhauMoi-2027" }));
    expect((await call(t2, "GET", "/auth/me")).status).toBe(401);
    expect((await call(t1, "GET", "/auth/me")).status).toBe(200);
    ok(await call(t1, "POST", "/auth/logout"));
    expect((await call(t1, "GET", "/auth/me")).status).toBe(401);
  });

  it("UAT-SEC-05 khóa tài khoản: không đăng nhập được, mở lại dùng tiếp", async () => {
    ok(await admin.del(`/admin/users/${userId}`));
    expect(code(await login("ql.test", "MatKhauMoi-2027"))).toBe("401 INVALID_CREDENTIALS");
    ok(await admin.patch(`/admin/users/${userId}`, { isActive: true }));
    ok(await login("ql.test", "MatKhauMoi-2027"));
    expect(code(await admin.patch(`/admin/users/${admin.userId}`, { isActive: false }))).toBe("409 SELF_LOCK");
  });

  it("chặn dò mật khẩu và yêu cầu từ trang khác", async () => {
    let last = "";
    for (let i = 0; i < 9; i++) last = code(await login("ai.do", "sai-mat-khau"));
    expect(last).toBe("429 RATE_LIMITED");
    expect(code(await login("ql.test", "MatKhauMoi-2027", { origin: "https://evil.example" }))).toBe("403 CSRF_REJECTED");
  });

  it("quên mật khẩu không tiết lộ tài khoản; quản trị nhận yêu cầu", async () => {
    const [x, y] = [await call(null, "POST", "/auth/request-reset", { login: "ql.test" }), await call(null, "POST", "/auth/request-reset", { login: "khong.co" })];
    expect(x.body).toEqual(y.body);
    expect(ok(await admin.get("/notifications")).items.filter((n: { type: string }) => n.type === "PASSWORD_RESET_REQUEST")).toHaveLength(1);
  });
});

describe("Phân quyền tại máy chủ", () => {
  it("chưa đăng nhập: mọi API dữ liệu trả 401", async () => {
    for (const u of ["/auth/me", "/employees", "/catalog", "/tasks", "/me/tasks", "/me/kpi", "/kpi/targets", "/monthly/overview", "/dashboard/summary", "/appeals", "/audit-events", "/notifications", "/departments"]) expect((await call(null, "GET", u)).status, u).toBe(401);
    expect((await call("khong-hop-le", "GET", "/tasks")).status).toBe(401);
  });

  it("nhân viên không gọi được API quản lý", async () => {
    const some = "11111111-1111-4111-8111-111111111111";
    const list: [string, string, unknown?][] = [
      ["GET", "/admin/users"], ["GET", "/admin/settings"], ["GET", "/setup/checklist"], ["GET", "/audit-events"], ["GET", "/reviews/queue"], ["GET", "/kpi/policies"], ["GET", "/monthly/overview"], ["GET", "/monthly/reports"], ["GET", "/employees/export"],
      ["POST", "/admin/users", {}], ["POST", "/employees", {}], ["PATCH", `/employees/${lt.employeeId}`, {}], ["DELETE", `/employees/${bv.employeeId}`], ["POST", "/catalog", {}], ["PATCH", "/catalog/SK.02", {}], ["POST", "/catalog/LET.02/approve", {}],
      ["PUT", `/kpi/targets/${lt.employeeId}/2027-01`, { monthlyPoints: "1" }], ["POST", `/kpi/targets/${some}/approve`, {}], ["POST", "/tasks", {}], ["POST", `/tasks/${some}/reopen`, {}], ["POST", `/reviews/${some}`, {}], ["POST", "/exceptions", {}], ["POST", "/adjustments", {}],
      ["POST", `/adjustments/${some}/approve`, {}], ["POST", `/appeals/${some}/decide`, {}], ["POST", "/monthly/reports", {}], ["POST", `/monthly/reports/${some}/approve-lock`, {}], ["POST", `/monthly/reports/${some}/revision`, {}], ["GET", `/monthly/reports/${some}/export?format=pdf`],
    ];
    for (const [m, u, b] of list) expect((await call(lt.token, m, u, b)).status, `${m} ${u}`).toBe(403);
    for (const u of ["/kpi/targets", "/work-plans", `/monthly/previews?departmentId=${dept.LT}&month=2027-01`]) expect((await lt.get(u)).status, u).toBe(403);
  });

  it("UAT-FR-007/SEC-01 nhân viên chỉ đọc hồ sơ mình, kể cả khi tự sửa tham số", async () => {
    expect(ok(await lt.get("/employees")).items.map((e: { id: string }) => e.id)).toEqual([lt.employeeId]);
    expect((await lt.get(`/employees/${bv.employeeId}`)).status).toBe(404);
    expect((await lt.get(`/employees?departmentId=${dept.BV}`)).status).toBe(403);
    const t = ok(await lt.get(`/tasks?employeeId=${bv.employeeId}`));
    expect(t.items.every((x: { assignments: { employeeId: string }[] }) => x.assignments.every((y) => y.employeeId === lt.employeeId))).toBe(true);
  });

  it("UAT-SEC-02 phụ trách LT: đọc đủ 64 mã nhưng không đọc KPI, nhân sự BV", async () => {
    expect(ok(await mLt.get("/catalog")).total).toBeGreaterThanOrEqual(64);
    expect(ok(await mLt.get("/catalog?departmentCode=BV")).total).toBe(10);
    expect((await mLt.get(`/monthly/previews?departmentId=${dept.BV}&month=2027-01`)).status).toBe(403);
    expect((await mLt.get(`/kpi/targets?departmentId=${dept.BV}`)).status).toBe(403);
    expect((await mLt.put(`/kpi/targets/${bv.employeeId}/2027-06`, { monthlyPoints: "50" })).status).toBe(403);
    expect((await mLt.get(`/employees/${bv.employeeId}`)).status).toBe(404);
    expect((await mLt.patch("/catalog/LET.01", { changes: { complexity: 5 }, changeReason: "Tự nâng" })).status).toBe(403);
  });

  it("không tự đổi vai trò; phụ trách phải có bộ phận; lãnh đạo không quản trị tài khoản", async () => {
    expect(code(await admin.post(`/admin/users/${admin.userId}/roles`, { roles: ["EMPLOYEE"] }))).toBe("409 SELF_ROLE_CHANGE");
    expect(code(await admin.post(`/admin/users/${mLt.userId}/roles`, { roles: ["DEPARTMENT_MANAGER"], departmentIds: [] }))).toBe("422 SCOPE_REQUIRED");
    expect((await leader.post("/admin/users", { login: "abc.def", displayName: "X Y", roles: ["SYSTEM_ADMIN"] })).status).toBe(403);
  });

  it("phụ trách kiêm nhân viên không tự nghiệm thu, tự duyệt mục tiêu của mình", async () => {
    const e = ok(await admin.post("/employees", { employeeCode: "Q-LT9", fullName: "Kiêm nhiệm", jobTitle: "Lễ tân", departmentId: dept.LT }));
    const both = await actor(["EMPLOYEE", "COMPANY_LEADER"], { employeeId: e.id });
    const t = ok(await mLt.put(`/kpi/targets/${e.id}/2027-07`, { monthlyPoints: "50" }));
    expect(code(await both.post(`/kpi/targets/${t.id}/approve`))).toBe("403 SELF_DECISION_DENIED");
    ok(await leader.post(`/kpi/targets/${t.id}/approve`));
  });
});

describe("Mục tiêu và danh mục", () => {
  it("UAT-FR-014/015 mặc định vị trí ưu tiên hơn bộ phận; giá trị chỉ là đề xuất tới khi duyệt", async () => {
    const mk = async (positionName: string | null, monthlyPoints: string) => {
      const d = ok(await leader.post("/kpi/target-defaults", { departmentId: dept.BV, positionName, monthlyPoints, effectiveFromMonth: "2027-08" }));
      ok(await leader.post(`/kpi/target-defaults/${d.id}/decide`));
    };
    const item = async () => ok(await leader.get(`/kpi/targets?month=2027-08&departmentId=${dept.BV}`)).items.find((x: { id: string }) => x.id === bv.employeeId);
    expect((await item()).suggestion).toBeNull();
    await mk(null, "70");
    expect(Number((await item()).suggestion.monthlyPoints)).toBe(70);
    await mk("Bảo vệ", "85");
    expect(Number((await item()).suggestion.monthlyPoints)).toBe(85);
    ok(await leader.post("/kpi/targets/from-defaults", { month: "2027-08", departmentId: dept.BV }));
    const r = await item();
    expect([r.approved, Number(r.pending.monthlyPoints)]).toEqual([null, 85]);
    expect(code(await leader.put(`/kpi/targets/${bv.employeeId}/2027-08`, { monthlyPoints: "0" }))).toBe("422 TARGET_INVALID");
  });

  it("thêm mã → dự thảo; ngừng dùng thì không giao được; không xóa khỏi CSDL", async () => {
    const body = { code: "TST.01", departmentId: dept.LT, category: "Kiểm thử", name: "Mã kiểm thử", componentDescription: "Mô tả kiểm thử", unit: "Ca", complexity: 2, acceptanceCriteria: "Đạt yêu cầu" };
    ok(await admin.post("/catalog", body));
    expect((await admin.post("/catalog", body)).status).toBe(409);
    expect((await admin.post("/catalog", { ...body, code: "TST.02", complexity: 6 })).status).toBe(400);
    expect(ok(await admin.get("/catalog/TST.01"))).toMatchObject({ approvalState: "DRAFT", officialEnabled: false });
    ok(await leader.post("/catalog/TST.01/approve", { effectiveMonth: "2027-09" }));
    ok(await leader.del("/catalog/TST.01", { reason: "Kết thúc kiểm thử" }));
    expect(ok(await admin.get("/catalog/TST.01"))).toMatchObject({ isArchived: true, officialEnabled: false });
  });

  it("nhập lại đúng tệp Excel nguồn không nhân đôi mã", async () => {
    const file = "reference_private/Danh_muc_KPI_5_bo_phan_64_cong_viec_MO_TA_CHUAN_HOA.xlsx";
    let data: Buffer;
    try {
      data = readFileSync(file);
    } catch {
      return; // máy không có tài liệu nguồn riêng tư
    }
    const f = new FormData();
    f.set("file", new File([new Uint8Array(data)], "danh-muc.xlsx"));
    const r = ok(await call(admin.token, "POST", "/catalog/import", f));
    expect(r.committed).toBe(false);
    expect([r.created, r.errors]).toEqual([0, 0]);
    expect(r.unchanged + r.updated).toBe(64);
  });
});

describe("Nhập nhân sự và nhật ký", () => {
  const csv = "employee_code,full_name,department_code,job_title,date_of_birth,phone,email\nQ-IMP1,Người nhập một,LT,Lễ tân,,0912345678,a@example.com\nQ-IMP2,Người nhập hai,BV,Bảo vệ,,,\n";
  it("UAT-SEC-06 xem trước không ghi; nhập giữ số 0 đầu, ngày sinh trống; nhập lại không trùng; không tự tạo tài khoản", async () => {
    const before = await getDb().$count(employees);
    expect(ok(await admin.post("/admin/import/employees", { csv }))).toMatchObject({ committed: false, created: 2, errors: 0 });
    expect(await getDb().$count(employees)).toBe(before);
    ok(await admin.post("/admin/import/employees", { csv, commit: true }));
    expect(ok(await admin.post("/admin/import/employees", { csv, commit: true }))).toMatchObject({ created: 0, unchanged: 2 });
    const [e] = await getDb().select().from(employees).where(eq(employees.employeeCode, "Q-IMP1"));
    expect(e).toMatchObject({ phone: "0912345678", birthDate: null });
    expect(ok(await admin.get("/employees?q=Q-IMP1")).items[0].hasAccount).toBe(false);
    expect(code(await admin.post("/admin/import/employees", { csv: `${csv}Q-IMP3,Sai bộ phận,XX,Lễ tân,,,\n`, commit: true }))).toBe("422 IMPORT_HAS_ERRORS");
  });

  it("UAT-FR-009/051 nhật ký có trước/sau, che số điện thoại, không có mật khẩu/token", async () => {
    ok(await admin.patch(`/employees/${lt.employeeId}`, { phone: "0987654321" }));
    const [log] = ok(await leader.get(`/audit-events?entityId=${lt.employeeId}&action=UPDATE`)).items;
    expect(log.newData.phone).toBe("*******321");
    expect(log.oldData.phone).toBe("*******001");
    const all = JSON.stringify(await getDb().select().from(auditEvents));
    expect(all).not.toMatch(/argon2|"password|0987654321|0912345678/i);
    expect(ok(await mLt.get("/audit-events")).items.every((x: { departmentId: string; ip: string | null }) => x.departmentId === dept.LT && x.ip === null)).toBe(true);
  });
});

describe("Thông báo chung", () => {
  type N = { id: string; type: string; title: string; body: string; priority: string; requiresConfirm: boolean };
  const mine = async (who: Actor, title: string) => (ok(await who.get("/notifications")).items as N[]).find((n) => n.type === "ANNOUNCEMENT" && n.title === title);
  const send = (who: Actor, over: Record<string, unknown> = {}) => who.post("/notifications/broadcast", { title: "Lịch nghỉ Tết", body: "Nghỉ từ 05/02.\nĐi làm lại 15/02.", ...over });

  it("chỉ quản trị, lãnh đạo, trưởng phòng gửi được; phụ trách bộ phận và nhân viên bị chặn", async () => {
    for (const who of [mLt, lt]) {
      expect(code(await send(who)), "gửi").toBe("403 PERMISSION_DENIED");
      expect((await who.get("/notifications/broadcast")).status, "xem lịch sử").toBe(403);
    }
    expect((await call(null, "POST", "/notifications/broadcast", { title: "abc", body: "abc" })).status).toBe(401);
    expect(code(await send(admin, { title: "ab" }))).toBe("400 INVALID_INPUT");
  });

  it("tới mọi tài khoản đang hoạt động trừ người gửi; đếm đã đọc và đã xác nhận", async () => {
    const head = await actor(["OFFICE_HEAD"], { name: "Trưởng phòng TB" });
    const r = ok(await send(head, { title: "Diễn tập phòng cháy", priority: "URGENT", requiresConfirm: true }));
    const active = await getDb().$count(users, eq(users.isActive, true));
    expect(r.recipients).toBe(active - 1);
    expect(await mine(head, "Diễn tập phòng cháy")).toBeUndefined();
    for (const who of [admin, leader, mLt, lt, bv]) expect((await mine(who, "Diễn tập phòng cháy"))?.priority, who.userId).toBe("URGENT");
    const n = (await mine(lt, "Diễn tập phòng cháy"))!;
    expect(n.body).toBe("Nghỉ từ 05/02.\nĐi làm lại 15/02.");
    ok(await lt.post("/notifications/read", { ids: [n.id] }));
    ok(await lt.post("/notifications/confirm", { id: n.id }));
    ok(await send(leader, { title: "Họp giao ban" }));
    for (const who of [admin, leader, head]) {
      const items = ok(await who.get("/notifications/broadcast")).items as { title: string; recipients: number; read: number; confirmed: number; sender: string }[];
      const a = items.find((x) => x.title === "Diễn tập phòng cháy")!;
      expect([a.recipients, a.read, a.confirmed, a.sender]).toEqual([active - 1, 1, 1, "Trưởng phòng TB"]);
      expect(items[0]!.title).toBe("Họp giao ban");
    }
    const log = await getDb().select().from(auditEvents).where(eq(auditEvents.action, "ANNOUNCEMENT_SENT"));
    expect(log.length).toBeGreaterThanOrEqual(2);
  });
});
