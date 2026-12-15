/**
 * Tạo tài khoản từ dòng lệnh (dùng cho quản trị viên đầu tiên). Không nhận mật khẩu: in ra liên kết kích hoạt một lần.
 *   npm run user:create -- --login admin --name "Quản trị hệ thống" --role SYSTEM_ADMIN
 *   Tùy chọn: --role lặp lại nhiều lần, --employee NV001, --dept HC,LT, --demo
 */
import { parseArgs } from "node:util";
import { eq, inArray } from "drizzle-orm";
import { selectDatabase } from "./env";

const { values } = parseArgs({
  options: { login: { type: "string" }, name: { type: "string" }, role: { type: "string", multiple: true }, employee: { type: "string" }, dept: { type: "string" }, demo: { type: "boolean" } },
});
if (values.demo) selectDatabase("demo");
const { closeDb, getDb } = await import("../src/db");
const { departments, employees } = await import("../src/db/schema");
const { createUser, zUser } = await import("../src/server/services/org");
try {
  const db = getDb();
  const depts = values.dept ? await db.select().from(departments).where(inArray(departments.code, values.dept.split(","))) : [];
  const [emp] = values.employee ? await db.select().from(employees).where(eq(employees.employeeCode, values.employee)) : [];
  if (values.employee && !emp) throw new Error(`Không có nhân sự ${values.employee}`);
  const input = zUser.safeParse({ login: values.login, displayName: values.name ?? emp?.fullName, roles: values.role, departmentIds: depts.map((d) => d.id), employeeId: emp?.id });
  if (!input.success) throw new Error(`Tham số không hợp lệ: ${input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const r = await createUser(null, input.data);
  console.log(`Đã tạo tài khoản ${input.data.login} (${input.data.roles.join(", ")}).`);
  console.log(`Liên kết kích hoạt, dùng một lần, hết hạn ${r.expiresAt.toLocaleString("vi-VN")}:\n${r.activationUrl}`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
