import "dotenv/config";
import { defineConfig } from "@playwright/test";

/** Chạy `npm run build` trước. Kiểm thử dùng CSDL kpi_test, không đụng dữ liệu chính thức hoặc demo. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:3102", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", viewport: { width: 1366, height: 850 }, actionTimeout: 15_000, screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: { command: "node --import tsx tests/e2e/server.ts", url: "http://localhost:3102/api/v1/health", timeout: 180_000, reuseExistingServer: false, stdout: "pipe" },
});
