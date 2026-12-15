import { toast } from "sonner";

/** Báo kết quả sao chép/sinh việc, nêu rõ việc bị bỏ qua và lý do. */
export const reportCreated = (r: { created: number; skipped: { title: string; reason: string }[]; alreadyExists?: number }) => {
  toast.success(`Đã tạo ${r.created} việc nháp${r.alreadyExists ? `, ${r.alreadyExists} việc đã có sẵn` : ""}`);
  for (const s of r.skipped.slice(0, 5)) toast.warning(`Bỏ qua "${s.title}": ${s.reason}`, { duration: 12_000 });
  if (r.skipped.length > 5) toast.warning(`Còn ${r.skipped.length - 5} việc khác bị bỏ qua.`);
};
