/**
 * Dựng CSDL cho bản chạy trên đám mây (Vercel + Neon): migration và nạp danh mục 7 nhóm. Chạy lại an toàn, không xóa dữ liệu.
 *   CLOUD_DATABASE_URL="postgres://...neon.tech/...?sslmode=require" npm run cloud:setup
 */

const url = process.env.CLOUD_DATABASE_URL;
if (!url) throw new Error("Đặt CLOUD_DATABASE_URL là chuỗi kết nối CSDL trên đám mây.");
process.env.DATABASE_URL = url;
process.env.APP_MODE = "OFFICIAL";
const { migrateDatabase } = await import("./migrate");
await migrateDatabase(url);
console.log("Migration: xong");
const { seedReference } = await import("../src/server/seed");
const r = await seedReference({ withEmployees: false });
console.log(`Danh mục: thêm ${r.added.departments} nhóm, ${r.added.jobs} mã, ${r.added.policies} chính sách dự thảo. Hiện có ${r.total.departments} nhóm, ${r.total.jobs} mã.`);
const { closeDb } = await import("../src/db");
await closeDb();
export {};
