/**
 * npm run jobs            chạy một lần các tác vụ định kỳ trên CSDL chính thức (thêm --demo cho bản demo)
 * npm run jobs -- --loop  lặp lại mỗi 10 phút (dùng trong Docker Compose)
 */
import { selectDatabase } from "./env";

const args = process.argv.slice(2);
selectDatabase(args.includes("--demo") ? "demo" : args.includes("--test") ? "test" : "official");
const { closeDb } = await import("../src/db");
const { runJobs } = await import("../src/server/services/jobs");

const once = async () => console.log(new Date().toISOString(), JSON.stringify(await runJobs()));
if (args.includes("--loop")) {
  for (;;) {
    await once().catch((e: unknown) => console.error("Tác vụ định kỳ lỗi:", (e as Error).message));
    await new Promise((r) => setTimeout(r, 10 * 60_000));
  }
}
try {
  await once();
} finally {
  await closeDb();
}
