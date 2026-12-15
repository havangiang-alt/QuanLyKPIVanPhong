import { vnDate } from "@/domain/time";
import { toCsv } from "@/lib/csv";
import { getDb } from "@/db";
import { api } from "@/server/api";
import { audit } from "@/server/audit";
import { listEmployees, zEmployeeQuery } from "@/server/services/org";

/** Xuất hồ sơ theo phạm vi, đúng cột của tệp nhập để nhập lại được. */
export const GET = api({ roles: ["SYSTEM_ADMIN", "COMPANY_LEADER", "DEPARTMENT_MANAGER"], query: zEmployeeQuery }, async ({ ctx, query }) => {
  const { items } = await listEmployees(ctx, query);
  await audit(getDb(), ctx, { entity: "employee", action: "EXPORT", new: { count: items.length } });
  const csv = toCsv(
    ["employee_code", "full_name", "birth_date", "phone", "email", "job_title", "department_code", "department_name", "employment_status"],
    items.map((e) => [e.employeeCode, e.fullName, e.birthDate, e.phone, e.email, e.jobTitle, e.departmentCode, e.departmentName, e.employmentStatus]),
  );
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="nhan-su-${vnDate()}.csv"`, "Cache-Control": "no-store" } });
});
