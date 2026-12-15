/**
 * npm run backup            sao lưu CSDL chính thức + tệp minh chứng/báo cáo vào backups/<thời điểm>/
 * npm run backup -- demo    sao lưu bản demo
 * Thư mục backups chứa dữ liệu cá nhân: giữ ở nơi hạn chế truy cập và chép thêm một bản ra máy khác.
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { counts, docker, fingerprint, running, sha256, stamp } from "./_dbtool.mjs";

const kind = process.argv[2] ?? "official";
if (!["official", "demo"].includes(kind)) throw new Error("Chỉ nhận official hoặc demo.");
const db = `kpi_${kind}`;
const dir = path.join("backups", `${stamp()}-${kind}`);
mkdirSync(dir, { recursive: true, mode: 0o700 });
try {
  docker(["exec", "-T", "db", "pg_dump", "-U", "postgres", "-Fc", db], { output: path.join(dir, "db.dump") });
  const files = path.join(dir, "files.tar");
  const service = kind === "official" ? "app" : "app-demo";
  let source;
  if (running(service)) {
    docker(["exec", "-T", service, "tar", "-cf", "-", "-C", "/data/files", "."], { output: files });
    source = `docker:${service}`;
  } else {
    source = kind === "official" ? (process.env.UPLOAD_DIR ?? "./storage/official") : "./storage/demo";
    if (existsSync(source)) {
      const r = spawnSync("tar", ["-cf", "files.tar", "-C", path.relative(dir, source).replaceAll("\\", "/"), "."], { stdio: "inherit", cwd: dir });
      if (r.status !== 0) throw new Error("Không đóng gói được thư mục tệp.");
    } else source = null;
  }
  const manifest = { database: db, createdAt: new Date().toISOString(), filesFrom: source, counts: counts(db), fingerprint: fingerprint(db), sha256: { "db.dump": sha256(path.join(dir, "db.dump")), ...(source ? { "files.tar": sha256(files) } : {}) } };
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  console.log(`Đã sao lưu ${db} vào ${dir}`);
  console.log(`Tệp đính kèm: ${source ?? "không có thư mục tệp"}. Số bảng: ${Object.keys(manifest.counts).length}.`);
} catch (e) {
  console.error(`SAO LƯU THẤT BẠI: ${e.message}`);
  process.exitCode = 1;
}
