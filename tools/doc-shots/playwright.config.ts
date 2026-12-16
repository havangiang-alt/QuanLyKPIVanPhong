/** Chụp ảnh màn hình cho tài liệu hướng dẫn: npx playwright test -c tools/doc-shots (cần `npm run build` trước). Dùng CSDL kpi_test với dữ liệu demo. */
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
export default defineConfig({
  testDir: here,
  workers: 1,
  timeout: 600_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3102", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", viewport: { width: 1366, height: 850 }, actionTimeout: 15_000 },
  webServer: { command: "node --import tsx tests/e2e/server.ts", cwd: root, url: "http://localhost:3102/api/v1/health", timeout: 180_000, reuseExistingServer: false, stdout: "pipe" },
});
