/**
 * Nơi lưu tệp minh chứng và báo cáo đã xuất.
 * - disk: thư mục UPLOAD_DIR (máy chủ thường, Docker).
 * - db: bảng stored_files trong PostgreSQL (máy chủ không có ổ đĩa lâu dài như Vercel). Tệp vẫn chỉ đọc qua API có kiểm tra quyền.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { storedFiles } from "@/db/schema";
import { env } from "@/lib/env";

const diskPath = (key: string) => {
  const root = path.resolve(env.uploadDir);
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw new Error("Đường dẫn tệp không hợp lệ");
  return p;
};

export async function saveFile(key: string, data: Buffer) {
  if (env.fileStorage === "db") {
    await getDb().insert(storedFiles).values({ key, data, byteSize: data.length }).onConflictDoUpdate({ target: storedFiles.key, set: { data, byteSize: data.length } });
    return;
  }
  const p = diskPath(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, data, { mode: 0o600 });
}

/** null = không có tệp */
export async function loadFile(key: string): Promise<Buffer | null> {
  if (env.fileStorage === "db") {
    const [f] = await getDb().select({ data: storedFiles.data }).from(storedFiles).where(eq(storedFiles.key, key));
    return f ? Buffer.from(f.data) : null;
  }
  return readFile(diskPath(key)).catch(() => null);
}
