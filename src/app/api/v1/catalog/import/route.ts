import { AppError, invalid } from "@/lib/errors";
import { api } from "@/server/api";
import { importCatalog } from "@/server/services/catalog";

const MAX = 5 * 1024 * 1024;

/** Nhận tệp XLSX theo mẫu nguồn (multipart). commit=1 mới ghi; mặc định chỉ xem trước. */
export const POST = api({ roles: ["SYSTEM_ADMIN", "OFFICE_HEAD"] }, async ({ req, ctx }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX + 10_000) throw invalid("FILE_TOO_LARGE", "Tệp vượt quá 5 MB.");
  const form = await req.formData().catch(() => {
    throw new AppError(400, "INVALID_INPUT", "Gửi tệp dạng multipart/form-data.");
  });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw invalid("FILE_REQUIRED", "Chọn tệp Excel danh mục công việc.");
  if (file.size > MAX) throw invalid("FILE_TOO_LARGE", "Tệp vượt quá 5 MB.");
  return importCatalog(ctx, Buffer.from(await file.arrayBuffer()), form.get("commit") === "1");
});
