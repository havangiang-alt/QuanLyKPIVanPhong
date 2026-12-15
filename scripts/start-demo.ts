/** npm run start:demo — chạy bản đã build với CSDL demo ở cổng 3101 (không cần Docker cho ứng dụng). */
import { spawn } from "node:child_process";
import { selectDatabase } from "./env";

selectDatabase("demo");
const port = new URL(process.env.APP_URL!).port || "3101";
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => child.kill(s));
