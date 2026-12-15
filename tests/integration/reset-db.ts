/** Làm mới CSDL kpi_test (không bao giờ đụng CSDL chính thức/demo) rồi nạp danh mục nguồn. */
import { rmSync } from "node:fs";
import { Client } from "pg";
import { selectDatabase } from "../../scripts/env";
import { migrateDatabase } from "../../scripts/migrate";

export async function resetTestDatabase() {
  selectDatabase("test");
  const url = process.env.TEST_MIGRATION_DATABASE_URL!;
  const c = new Client({ connectionString: url });
  await c.connect();
  const name = (await c.query("SELECT current_database() AS n")).rows[0].n;
  if (name !== "kpi_test") throw new Error(`Từ chối chạy kiểm thử trên CSDL ${name}`);
  await c.query("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await c.end();
  await migrateDatabase(url);
  rmSync("./storage/test", { recursive: true, force: true });
}
