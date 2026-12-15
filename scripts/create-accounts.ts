/**
 * Nhập nhân sự và tạo tài khoản hàng loạt với mật khẩu tạm (bắt buộc đổi khi đăng nhập lần đầu).
 *
 *   CLOUD_DATABASE_URL=... npx tsx scripts/create-accounts.ts --file <danh-sach.csv> --out <tai-khoan.csv> [--staff-accounts] [--trial-approve <YYYY-MM>]
 *
 * Tệp vào: cột employee_code, full_name, department_code, job_title (tùy chọn phone, email, role).
 * Tên đăng nhập: tên chính + chữ cái đầu của họ và tên đệm, không dấu (Nguyễn Thị Liện → liennt); trùng thì thêm số 2, 3…
 * --staff-accounts: tạo thêm quantri, lanhdao, truongphong, ketoan cho chủ dự án nhận lại.
 * --trial-approve: lãnh đạo duyệt toàn bộ danh mục và chính sách 7 nhóm từ tháng đã chọn để CHẠY THỬ. Chỉ dùng khi chủ dự án đồng ý.
 * Tệp ra chứa mật khẩu: lưu trong seed/private (không lên Git), phát riêng cho từng người rồi xóa.
 */
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { file: { type: "string" }, out: { type: "string" }, "staff-accounts": { type: "boolean" }, "trial-approve": { type: "string" } } });
if (!a.file || !a.out) throw new Error("Cần --file và --out");
const url = process.env.CLOUD_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("Thiếu CLOUD_DATABASE_URL");
process.env.DATABASE_URL = url;
process.env.APP_MODE = "OFFICIAL";

const { eq, isNull, sql } = await import("drizzle-orm");
const { closeDb, getDb } = await import("../src/db");
const { departments, employees, jobs, kpiPolicies, users } = await import("../src/db/schema");
const { parseCsv, toCsv } = await import("../src/lib/csv");
const { ROLE } = await import("../src/lib/labels");
const { createUser, importEmployees } = await import("../src/server/services/org");
const { assertPasswordPolicy, hashPassword } = await import("../src/server/services/auth");
const { loadUserById } = await import("../src/server/session");
type Role = import("../src/domain/constants").Role;

/** Nguyễn Thị Liện → liennt */
export const loginOf = (fullName: string) => {
  const words = fullName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  return words.at(-1)! + words.slice(0, -1).map((w) => w[0]).join("");
};
const ALPHA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
const tempPassword = (login: string) => {
  for (;;) {
    const p = `${Array.from({ length: 6 }, () => ALPHA[randomInt(ALPHA.length)]).join("")}-${randomInt(1000, 9999)}-${ALPHA[randomInt(ALPHA.length)]}${randomInt(10, 99)}`;
    try {
      assertPasswordPolicy(p, login);
      return p;
    } catch {
      /* thử lại */
    }
  }
};

const db = getDb();
const taken = new Set((await db.select({ l: users.login }).from(users)).map((u) => u.l));
const uniqueLogin = (base: string) => {
  let l = base.length >= 3 ? base : `${base}nv`;
  for (let i = 2; taken.has(l); i++) l = `${base}${i}`;
  taken.add(l);
  return l;
};
const out: (string | null)[][] = [];
const make = async (login: string, displayName: string, roles: Role[], employeeId: string | null, group: string) => {
  const u = await createUser(null, { login, displayName, roles, departmentIds: [], employeeId });
  const password = tempPassword(login);
  await db.update(users).set({ passwordHash: await hashPassword(password), forcePasswordChange: true }).where(eq(users.id, u.id));
  out.push([displayName, group, login, password, roles.map((r) => ROLE[r]).join(", ")]);
  return u.id;
};

try {
  const rows = parseCsv(readFileSync(a.file, "utf8"));
  const r = await importEmployees(null, { csv: readFileSync(a.file, "utf8"), commit: true });
  console.log(`Nhân sự: thêm ${r.created}, cập nhật ${r.updated}, giữ nguyên ${r.unchanged}`);
  const ds = await db.select().from(departments);
  const free = await db.select({ e: employees }).from(employees).leftJoin(users, eq(users.employeeId, employees.id)).where(isNull(users.id)).orderBy(employees.employeeCode);
  for (const { e } of free) {
    const role = (rows.find((x) => x.employee_code === e.employeeCode)?.role || "EMPLOYEE") as Role;
    await make(uniqueLogin(loginOf(e.fullName)), e.fullName, [role], e.id, ds.find((d) => d.id === e.departmentId)!.name);
  }
  let leader: string | null = null;
  if (a["staff-accounts"]) {
    const staff: [string, string, Role][] = [["quantri", "Quản trị hệ thống", "SYSTEM_ADMIN"], ["lanhdao", "Lãnh đạo công ty", "COMPANY_LEADER"], ["truongphong", "Trưởng phòng Hành chính", "OFFICE_HEAD"], ["ketoan", "Kế toán", "ACCOUNTANT"]];
    for (const [login, name, role] of staff) {
      if (taken.has(login)) continue;
      taken.add(login);
      const id = await make(login, name, [role], null, "—");
      if (role === "COMPANY_LEADER") leader = id;
    }
  }
  if (a["trial-approve"]) {
    const month = a["trial-approve"];
    const [l] = leader ? [{ id: leader }] : await db.execute<{ id: string }>(sql`SELECT u.id FROM app_users u JOIN user_roles r ON r.user_id = u.id WHERE r.role_key = 'COMPANY_LEADER' AND u.is_active ORDER BY u.created_at LIMIT 1`).then((x) => x.rows);
    const [ad] = await db.execute<{ id: string }>(sql`SELECT u.id FROM app_users u JOIN user_roles r ON r.user_id = u.id WHERE r.role_key = 'SYSTEM_ADMIN' AND u.is_active ORDER BY u.created_at LIMIT 1`).then((x) => x.rows);
    if (!l || !ad) throw new Error("Cần một tài khoản lãnh đạo và một tài khoản quản trị để ghi phê duyệt");
    const ctx = async (id: string) => ({ user: (await loadUserById(id))!, requestId: "cli-trial", ip: null, userAgent: "create-accounts" });
    const [lead, admin] = [await ctx(l.id), await ctx(ad.id)];
    const reason = `Phê duyệt để CHẠY THỬ theo chỉ đạo của chủ dự án; chưa dùng đánh giá chính thức`;
    const { approveJobs } = await import("../src/server/services/catalog");
    const { decidePolicy } = await import("../src/server/services/policy");
    const { decideSetting, proposeSetting } = await import("../src/server/services/period");
    const pending = await db.execute<{ code: string }>(sql`SELECT DISTINCT j.code FROM jobs j JOIN job_versions v ON v.job_id = j.id WHERE v.approval_state IN ('DRAFT','PROPOSED') AND NOT j.is_archived ORDER BY 1`);
    await approveJobs(lead, pending.rows.map((x) => x.code), month, reason);
    const [p] = await db.select().from(kpiPolicies).where(eq(kpiPolicies.calcMode, "KPI7"));
    if (p?.approvalState === "DRAFT" || p?.approvalState === "PROPOSED") await decidePolicy(lead, p.id, { approve: true, effectiveMonth: month, reason });
    for (const [key, value] of [["pilot_start_month", month], ["performance_month_rule", "END_DATE"]] as const) {
      await proposeSetting(admin, key, value);
      await decideSetting(lead, key, { approve: true, reason });
    }
    console.log(`Đã duyệt ${pending.rows.length}/${await db.$count(jobs)} mã, chính sách 7 nhóm và thiết lập chạy thử từ tháng ${month}`);
  }
  writeFileSync(a.out, toCsv(["Họ và tên", "Nhóm", "Tên đăng nhập", "Mật khẩu tạm", "Vai trò"], out), { mode: 0o600 });
  console.log(`Đã tạo ${out.length} tài khoản. Danh sách mật khẩu tạm: ${a.out}`);
} finally {
  await closeDb();
}
