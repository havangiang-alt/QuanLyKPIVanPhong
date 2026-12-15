/** Máy chủ cho kiểm thử giao diện: làm mới CSDL kpi_test, nạp dữ liệu demo rồi chạy bản đã build ở cổng 3102. */
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { resetTestDatabase as setup } from "../integration/reset-db";

const url = "http://localhost:3102";
await setup();
const env = { ...process.env, DEMO_DATABASE_URL: process.env.TEST_DATABASE_URL, DEMO_APP_URL: url, UPLOAD_DIR: "./storage/test/e2e" };
const seeded = spawnSync(process.execPath, ["--import", "tsx", "scripts/seed-demo.ts"], { stdio: "inherit", env });
if (seeded.status) process.exit(seeded.status);
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3102"], {
  stdio: "inherit",
  env: { ...env, APP_MODE: "DEMO", APP_URL: url, DATABASE_URL: process.env.TEST_DATABASE_URL },
});
child.on("exit", (c) => process.exit(c ?? 0));
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => child.kill(s));
