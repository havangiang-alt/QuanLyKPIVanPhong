/** Chọn CSDL cho các lệnh CLI trước khi nạp ứng dụng. */
import "dotenv/config";

export function selectDatabase(name: "official" | "demo" | "test") {
  if (name === "official") return;
  const prefix = name === "demo" ? "DEMO" : "TEST";
  const url = process.env[`${prefix}_DATABASE_URL`];
  if (!url) throw new Error(`Thiếu ${prefix}_DATABASE_URL trong .env`);
  // kpi_test được phép nạp dữ liệu demo để chạy kiểm thử giao diện (tests/e2e).
  const db = new URL(url).pathname.slice(1);
  if (!db.includes(name) && db !== "kpi_test") throw new Error(`${prefix}_DATABASE_URL không trỏ tới CSDL ${name}.`);
  process.env.DATABASE_URL = url;
  process.env.APP_MODE = name === "demo" ? "DEMO" : "OFFICIAL";
  if (name === "demo") {
    process.env.APP_URL = process.env.DEMO_APP_URL || "http://localhost:3101";
    if (!/demo|e2e/.test(process.env.UPLOAD_DIR ?? "")) process.env.UPLOAD_DIR = "./storage/demo";
  } else process.env.UPLOAD_DIR = "./storage/test";
}
