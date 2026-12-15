/**
 * npm run restore -- backups/<thư mục>              khôi phục sang CSDL MỚI và đối chiếu, không đụng dữ liệu đang dùng
 * npm run restore -- backups/<thư mục> --activate   sau khi đối chiếu đạt, đổi tên CSDL mới thành CSDL đang dùng.
 *                                                   CSDL cũ được giữ lại với tên kpi_..._cu_<thời điểm>. Phải dừng ứng dụng trước.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { counts, docker, fingerprint, psql, running, sha256, stamp } from "./_dbtool.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const activate = args.includes("--activate");
try {
  if (!dir || !existsSync(path.join(dir, "manifest.json"))) throw new Error("Chỉ rõ thư mục sao lưu, ví dụ: npm run restore -- backups/20261214-133000-official");
  const m = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  if (!/^kpi_(official|demo)$/.test(m.database)) throw new Error("Tệp kê khai sao lưu không hợp lệ.");
  for (const [f, h] of Object.entries(m.sha256)) if (sha256(path.join(dir, f)) !== h) throw new Error(`Tệp ${f} bị hỏng hoặc đã thay đổi (SHA-256 không khớp).`);
  const service = m.database === "kpi_official" ? "app" : "app-demo";
  if (activate && running(service)) throw new Error(`Dừng ứng dụng trước: docker compose stop ${service}`);

  const at = stamp().replace("-", "_");
  const target = `${m.database}_khoiphuc_${at}`;
  psql("postgres", `CREATE DATABASE ${target} OWNER kpi_owner`);
  psql("postgres", `REVOKE CONNECT ON DATABASE ${target} FROM PUBLIC`);
  psql("postgres", `GRANT CONNECT ON DATABASE ${target} TO kpi_app`);
  docker(["exec", "-T", "db", "pg_restore", "-U", "postgres", "-d", target, "--exit-on-error"], { input: path.join(dir, "db.dump") });
  const now = counts(target);
  const diff = Object.keys({ ...now, ...m.counts }).filter((t) => now[t] !== m.counts[t]);
  if (diff.length) throw new Error(`Số dòng không khớp ở bảng: ${diff.join(", ")}`);
  if (fingerprint(target) !== m.fingerprint) throw new Error("Dữ liệu điểm/nghiệm thu không khớp bản sao lưu.");
  console.log(`CSDL: đã khôi phục vào ${target}; ${Object.keys(now).length} bảng và dữ liệu điểm khớp bản sao lưu.`);

  if (m.sha256["files.tar"]) {
    const out = path.join(dir, "files");
    mkdirSync(out, { recursive: true });
    if (spawnSync("tar", ["-xf", "../files.tar"], { cwd: out, stdio: "inherit" }).status !== 0) throw new Error("Không giải nén được tệp đính kèm.");
    console.log(`Tệp đính kèm: đã giải nén vào ${out}`);
  }
  if (activate) {
    psql("postgres", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('${m.database}', '${target}') AND pid <> pg_backend_pid()`);
    psql("postgres", `ALTER DATABASE ${m.database} RENAME TO ${m.database}_cu_${at}`);
    psql("postgres", `ALTER DATABASE ${target} RENAME TO ${m.database}`);
    console.log(`Đã đưa bản khôi phục vào sử dụng. CSDL cũ giữ tại ${m.database}_cu_${at}.`);
    if (m.sha256["files.tar"]) {
      if (m.filesFrom?.startsWith("docker:")) {
        docker(["run", "--rm", "-T", "--no-deps", "--entrypoint", "tar", service, "-xf", "-", "-C", "/data/files"], { input: path.join(dir, "files.tar") });
        console.log("Đã đưa tệp đính kèm trở lại kho tệp của ứng dụng.");
      } else console.log(`Chép nội dung ${path.join(dir, "files")} vào ${m.filesFrom} rồi khởi động ứng dụng.`);
    }
  } else console.log("Chưa thay đổi dữ liệu đang dùng. Thêm --activate để đưa bản khôi phục vào sử dụng.");
} catch (e) {
  console.error(`KHÔI PHỤC THẤT BẠI: ${e.message}`);
  process.exitCode = 1;
}
