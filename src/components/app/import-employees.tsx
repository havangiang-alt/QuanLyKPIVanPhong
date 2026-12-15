"use client";
import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { act, call, errorText, type Res } from "@/lib/client";
import type { importEmployees } from "@/server/services/org";
import { DataTable } from "./data-table";
import { Notice } from "./page";

const ACTION: Record<string, string> = { CREATE: "Thêm mới", UPDATE: "Cập nhật", UNCHANGED: "Không đổi", ERROR: "Lỗi" };

/** Nhập CSV hai bước: xem trước rồi mới ghi. Không tự tạo tài khoản hay mật khẩu. */
export function ImportEmployees() {
  const input = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [data, setData] = useState<Res<typeof importEmployees> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = async (file: File) => {
    const text = await file.text();
    setCsv(text);
    setData(null);
    setError(null);
    try {
      setData(await call("POST", "/admin/import/employees", { csv: text }));
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <>
      <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-label="Chọn tệp CSV nhân sự" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void preview(f); }} />
      <Button variant="outline" onClick={() => input.current?.click()}><FileUp /> Nhập CSV</Button>
      <Dialog open={csv !== null} onOpenChange={(o) => !o && !busy && setCsv(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Xem trước dữ liệu nhân sự</DialogTitle>
            <DialogDescription>Kiểm tra trước khi ghi. Tệp cần đúng các cột như tệp xuất CSV.</DialogDescription>
          </DialogHeader>
          {error && <Notice tone="bad">{error}</Notice>}
          {!data && !error && <p>Đang đọc tệp…</p>}
          {data && (
            <>
              <p>Thêm mới {data.created}, cập nhật {data.updated}, không đổi {data.unchanged}, lỗi {data.errors}.</p>
              <div className="rounded-md border">
                <DataTable rows={data.rows.filter((r) => r.action !== "UNCHANGED")} rowKey={(r) => `${r.line}`} pageSize={20} empty="Không có thay đổi nào" cols={[
                  { key: "l", header: "Dòng", num: true, cell: (r) => r.line },
                  { key: "n", header: "Nhân viên", mobile: "title", cell: (r) => `${r.employeeCode} ${r.fullName}` },
                  { key: "a", header: "Kết quả", cell: (r) => <>{ACTION[r.action] ?? r.action}{r.message && <span className="block text-destructive">{r.message}</span>}</> },
                ]} />
              </div>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCsv(null)} disabled={busy}>Đóng</Button>
            <Button
              disabled={busy || !data || data.errors > 0 || data.created + data.updated === 0}
              onClick={async () => {
                setBusy(true);
                if (await act(() => call("POST", "/admin/import/employees", { csv, commit: true }), "Đã nhập dữ liệu nhân sự")) setCsv(null);
                setBusy(false);
              }}
            >
              Ghi {data ? data.created + data.updated : 0} dòng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
