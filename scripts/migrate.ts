/** Chạy migration. Mặc định: CSDL chính thức; --demo, --test hoặc --all. Không bao giờ xóa dữ liệu. */
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { fileURLToPath } from "node:url";

export async function migrateDatabase(url: string) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
    // Vai trò ứng dụng chỉ có quyền dữ liệu, không đổi được cấu trúc; nhật ký chỉ thêm/đọc.
    // CSDL đám mây chỉ có một tài khoản (Neon, Vercel Postgres) thì bỏ qua bước phân quyền này.
    const { rows } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'kpi_app'");
    if (!rows.length) return;
    await client.query(`
      GRANT USAGE ON SCHEMA public TO kpi_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO kpi_app;
      GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO kpi_app;
      REVOKE UPDATE, DELETE, TRUNCATE ON audit_events, task_reviews, task_submissions, task_progress, monthly_employee_scores, report_exports, task_score_ledger, task_decisions, shift_changes, vehicle_checks, vehicle_services, job_runs, import_batches FROM kpi_app;
      REVOKE DELETE ON employees, app_users, jobs, job_versions, kpi_policies, employee_month_targets, monthly_report_versions, appeals, exceptions, score_adjustments, group_memberships, grade_policies, report_deliveries, shifts, shift_handovers, shift_logs, vehicles, vehicle_bookings, vehicle_incidents, quality_inspections, quality_findings, overload_requests, task_proposals, stored_files FROM kpi_app;
    `);
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const all = args.includes("--all");
  const targets: [string, string | undefined][] = [];
  if (all || (!args.includes("--demo") && !args.includes("--test"))) targets.push(["official", process.env.MIGRATION_DATABASE_URL]);
  if (all || args.includes("--demo")) targets.push(["demo", process.env.DEMO_MIGRATION_DATABASE_URL]);
  if (args.includes("--test")) targets.push(["test", process.env.TEST_MIGRATION_DATABASE_URL]);
  for (const [name, url] of targets) {
    if (!url) throw new Error(`Thiếu URL migration cho CSDL ${name}`);
    await migrateDatabase(url);
    console.log(`Migration OK: ${name}`);
  }
}
