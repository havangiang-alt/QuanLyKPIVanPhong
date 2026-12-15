/** npm run db:reset:demo — CHỈ xóa CSDL demo (dữ liệu giả lập) rồi tạo lại. Từ chối mọi CSDL khác. */
import "./env";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { migrateDatabase } from "./migrate";

const url = process.env.DEMO_MIGRATION_DATABASE_URL;
if (!url) throw new Error("Thiếu DEMO_MIGRATION_DATABASE_URL");
const client = new Client({ connectionString: url });
await client.connect();
const name = (await client.query("SELECT current_database() AS n")).rows[0].n as string;
if (name !== "kpi_demo") throw new Error(`Từ chối: "${name}" không phải CSDL demo.`);
await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await client.end();
await migrateDatabase(url);
process.exitCode = spawnSync("npx", ["tsx", "scripts/seed-demo.ts"], { stdio: "inherit", shell: true }).status ?? 1;
