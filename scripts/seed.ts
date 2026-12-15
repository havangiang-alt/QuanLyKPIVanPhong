/** npm run db:seed [-- --dry-run]  — nạp 7 nhóm, 88 mã, 21 nhân sự, chính sách dự thảo. Chạy lại an toàn. */
import "./env";
import { closeDb } from "../src/db";
import { seedReference } from "../src/server/seed";

const dryRun = process.argv.includes("--dry-run");
const r = await seedReference({ withEmployees: true, dryRun });
console.log(dryRun ? "[CHẠY THỬ – không ghi dữ liệu]" : "[ĐÃ NẠP]");
console.log(`Thêm mới: ${r.added.departments} bộ phận, ${r.added.jobs} mã công việc, ${r.added.employees} nhân sự, ${r.added.policies} chính sách dự thảo, ${r.added.reviews} bản rà soát mã cũ`);
console.log(`Hiện có: ${r.total.departments} bộ phận, ${r.total.jobs} mã (${r.total.kpi7Jobs} đã được lãnh đạo duyệt theo quy tắc 7 nhóm), ${r.total.employees} nhân sự`);
if (r.note) console.log(r.note);
await closeDb();
