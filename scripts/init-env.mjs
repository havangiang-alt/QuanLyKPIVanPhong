// Tạo .env từ .env.example với mật khẩu ngẫu nhiên. Không ghi đè .env đang có.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) {
  console.log(".env đã tồn tại - giữ nguyên.");
  process.exit(0);
}
const secret = (n = 18) => randomBytes(n).toString("base64url");
const app = secret();
const owner = secret();
const text = readFileSync(".env.example", "utf8")
  .replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${secret()}`)
  .replace(/^KPI_OWNER_PASSWORD=.*$/m, `KPI_OWNER_PASSWORD=${owner}`)
  .replace(/^KPI_APP_PASSWORD=.*$/m, `KPI_APP_PASSWORD=${app}`)
  .replace(/^DEMO_PASSWORD=.*$/m, `DEMO_PASSWORD=Demo-${secret(9)}`)
  .replaceAll("__APP__", app)
  .replaceAll("__OWNER__", owner);
writeFileSync(".env", text, { mode: 0o600 });
console.log("Đã tạo .env với mật khẩu ngẫu nhiên. Xem DEMO_PASSWORD trong .env để đăng nhập bản demo.");
