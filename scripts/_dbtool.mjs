/** Công cụ dùng chung cho sao lưu/khôi phục: gọi lệnh trong container db/app của docker compose. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, openSync, readFileSync } from "node:fs";

export function docker(args, { input, output } = {}) {
  const inFd = input ? openSync(input, "r") : "ignore";
  const outFd = output ? openSync(output, "w", 0o600) : "pipe";
  const r = spawnSync("docker", ["compose", ...args], { stdio: [inFd, outFd, "pipe"], maxBuffer: 1 << 28 });
  if (input) closeSync(inFd);
  if (output) closeSync(outFd);
  if (r.error) throw new Error(`Không chạy được docker: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`docker compose ${args.slice(0, 4).join(" ")}… lỗi: ${r.stderr.toString().trim()}`);
  return output ? "" : r.stdout.toString();
}
export const psql = (db, sql) => docker(["exec", "-T", "db", "psql", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-Atc", sql]).trim();
/** Số dòng thực của mọi bảng, để đối chiếu sau khôi phục. */
export function counts(db) {
  const tables = psql(db, "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1").split(/\r?\n/).filter(Boolean);
  if (!tables.length) return {};
  const out = psql(db, tables.map((t) => `SELECT '${t}', count(*) FROM public."${t}"`).join(" UNION ALL "));
  return Object.fromEntries(out.split(/\r?\n/).map((l) => l.split("|")).map(([t, n]) => [t, Number(n)]).sort());
}
/** Dấu vân tay dữ liệu điểm: thay đổi nếu bất kỳ điểm, nghiệm thu hoặc báo cáo nào khác đi. */
export const fingerprint = (db) =>
  psql(db, "SELECT md5(coalesce(string_agg(x, ',' ORDER BY x), '')) FROM (SELECT id::text || coalesce(report_sha256, '') || status AS x FROM monthly_report_versions UNION ALL SELECT t::text FROM task_reviews t UNION ALL SELECT a::text FROM task_assignments a) q");
export const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
export const running = (service) => docker(["ps", "--services", "--status", "running"]).split(/\r?\n/).includes(service);
export const stamp = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
