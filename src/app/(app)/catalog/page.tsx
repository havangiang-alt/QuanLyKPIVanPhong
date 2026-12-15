"use client";
import { CheckCheck, FileUp, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { DataTable } from "@/components/app/data-table";
import { FilterBar, Pick, Search, useDepartments, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { jobBody, jobFields } from "@/components/app/job-fields";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { ApprovalTag, Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { vnMonth } from "@/domain/time";
import { act, call, errorText, qs, type Res, useApi } from "@/lib/client";
import { fmtNum } from "@/lib/labels";
import type { importCatalog, listCatalog } from "@/server/services/catalog";

export default function Catalog() {
  const me = useMe();
  const router = useRouter();
  const { all } = useDepartments();
  const [f, set] = useFilters({ dept: "", category: "", status: "", q: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const reason = useReasonField({ label: "Ghi chú phê duyệt" });
  const res = useApi<Res<typeof listCatalog>>(`/catalog${qs({ departmentCode: f.dept, status: f.status, q: f.q })}`);
  const items = res.data?.items ?? [];
  const pending = items.filter((j) => j.pendingVersion && !j.isArchived);
  const chosen = picked.filter((c) => pending.some((j) => j.code === c));
  return (
    <>
      <PageHeader title="Danh mục công việc" description="Chỉ mã đã được phê duyệt mới dùng để giao việc và chấm KPI.">
        {me.can.approve && chosen.length > 0 && (
          <FormDialog
            label={`Phê duyệt ${chosen.length} mã`}
            icon={<CheckCheck />}
            size="default"
            variant="default"
            title={`Phê duyệt ${chosen.length} mã công việc`}
            description={chosen.join(", ")}
            fields={[{ name: "month", label: "Hiệu lực từ tháng", required: true, value: vnMonth(), placeholder: "YYYY-MM" }, reason]}
            submit="Phê duyệt"
            done="Đã phê duyệt"
            onSubmit={(v) => call("POST", "/catalog/approve-bulk", { codes: chosen, effectiveMonth: str(v.month), reason: str(v.reason) })}
            after={() => setPicked([])}
          />
        )}
        {(me.can.admin || me.can.head) && (
          <>
            <Import />
            <FormDialog
              label="Thêm mã"
              icon={<Plus />}
              size="default"
              wide
              title="Thêm mã công việc"
              description="Mã mới ở trạng thái dự thảo cho tới khi lãnh đạo phê duyệt."
              fields={[
                { name: "code", label: "Mã", required: true, placeholder: "Ví dụ: HC.20" },
                { name: "dept", label: "Bộ phận", type: "select", required: true, options: all.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name })) },
                { name: "category", label: "Nhóm công việc", required: true, wide: true },
                ...jobFields(),
              ]}
              submit="Lưu dự thảo"
              done="Đã thêm mã dự thảo"
              onSubmit={(v) => call("POST", "/catalog", { code: str(v.code).trim(), departmentId: str(v.dept), category: str(v.category), ...jobBody(v) })}
              after={(r) => router.push(`/catalog/${(r as { code: string }).code}`)}
            />
          </>
        )}
      </PageHeader>
      <FilterBar>
        <Pick label="Bộ phận" value={f.dept} onChange={(dept) => set({ dept, category: "" })} all="Tất cả" options={all.map((d) => ({ value: d.code, label: d.name }))} />
        <Pick label="Nhóm công việc" value={f.category} onChange={(category) => set({ category })} all="Tất cả" options={[...new Set(items.map((j) => j.category))].map((c) => ({ value: c, label: c }))} />
        <Pick label="Tình trạng" value={f.status} onChange={(status) => set({ status })} all="Tất cả" options={[{ value: "APPROVED", label: "Đang áp dụng" }, { value: "PENDING", label: "Dự thảo / chờ duyệt" }, { value: "ARCHIVED", label: "Ngừng sử dụng" }]} />
        <Search value={f.q} onChange={(q) => set({ q })} placeholder="Mã hoặc tên công việc" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <>
            {me.can.approve && pending.length > 0 && (
              <label className="mb-3 flex w-fit items-center gap-2">
                <Checkbox checked={chosen.length === pending.length} onCheckedChange={(c) => setPicked(c === true ? pending.map((j) => j.code) : [])} /> Chọn tất cả {pending.length} mã chờ duyệt trong danh sách
              </label>
            )}
            <Section flush>
              <DataTable
                rows={d.items.filter((j) => !f.category || j.category === f.category)}
                rowKey={(j) => j.id}
                pageSize={30}
                empty="Không có mã phù hợp"
                cols={[
                  { key: "c", header: "Mã", sort: (j) => j.code, cell: (j) => (
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      {me.can.approve && j.pendingVersion && !j.isArchived && <Checkbox aria-label={`Chọn ${j.code}`} checked={picked.includes(j.code)} onCheckedChange={(c) => setPicked((s) => (c === true ? [...s, j.code] : s.filter((x) => x !== j.code)))} />}
                      {j.code}
                    </span>
                  ) },
                  { key: "n", header: "Công việc", mobile: "title", className: "min-w-60", sort: (j) => j.name, cell: (j) => <><Link href={`/catalog/${j.code}`} className="font-medium text-primary hover:underline">{j.name}</Link><span className="block text-xs font-normal text-muted-foreground">{j.departmentName}{j.category !== j.departmentName ? ` · ${j.category}` : ""}</span>{j.reviewNote && !j.reviewNote.startsWith("Cần xác nhận") && j.pendingVersion && <span className="block text-xs font-normal text-muted-foreground">Cần làm rõ. {j.reviewNote}</span>}</> },
                  { key: "d", header: "D", num: true, sort: (j) => j.complexity, cell: (j) => j.complexity },
                  { key: "p", header: "Điểm chuẩn", num: true, sort: (j) => Number(j.basePoints), cell: (j) => fmtNum(j.basePoints) },
                  { key: "u", header: "Hệ số quy mô", cell: (j) => (j.scaleRules && (j.scaleRules["1.5"] || j.scaleRules["2"]) ? "Có ngưỡng" : <span className="text-muted-foreground">Chỉ hệ số 1</span>) },
                  { key: "s", header: "Tình trạng", cell: (j) => (
                    <span className="flex flex-wrap gap-1">
                      {j.isArchived ? <ApprovalTag value="ARCHIVED" /> : j.officialEnabled ? <ApprovalTag value="APPROVED" /> : <Tag tone="wait">Chưa được áp dụng tính KPI</Tag>}
                      {j.pendingVersion && !j.isArchived && <ApprovalTag value={j.pendingVersion.state} />}
                    </span>
                  ) },
                ]}
              />
            </Section>
          </>
        )}
      </Load>
    </>
  );
}

/** Nhập Excel hai bước: xem trước từng dòng rồi mới ghi. */
function Import() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<Res<typeof importCatalog> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = (x: File, commit: boolean) => {
    const form = new FormData();
    form.set("file", x);
    if (commit) form.set("commit", "1");
    return call<Res<typeof importCatalog>>("POST", "/catalog/import", form);
  };
  const preview = async (x: File) => {
    setFile(x);
    setData(null);
    setError(null);
    try {
      setData(await send(x, false));
    } catch (e) {
      setError(errorText(e));
    }
  };
  const ACTION: Record<string, string> = { CREATE: "Thêm mới (dự thảo)", NEW_VERSION: "Phiên bản mới (dự thảo)", UNCHANGED: "Không đổi", ERROR: "Lỗi" };
  return (
    <>
      <input ref={input} type="file" accept=".xlsx" className="sr-only" tabIndex={-1} aria-label="Chọn tệp Excel danh mục" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) void preview(x); }} />
      <Button variant="outline" onClick={() => input.current?.click()}><FileUp /> Nhập Excel</Button>
      <Dialog open={!!file} onOpenChange={(o) => !o && !busy && setFile(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Xem trước tệp {file?.name}</DialogTitle>
            <DialogDescription>Dòng mới hoặc thay đổi luôn được lưu ở trạng thái dự thảo, chờ lãnh đạo phê duyệt.</DialogDescription>
          </DialogHeader>
          {error && <Notice tone="bad">{error}</Notice>}
          {!data && !error && <p>Đang đọc tệp…</p>}
          {data && (
            <>
              <p>Thêm mới {data.created}, cập nhật {data.updated}, không đổi {data.unchanged}, lỗi {data.errors}.</p>
              <div className="rounded-md border">
                <DataTable rows={data.rows.filter((r) => r.action !== "UNCHANGED")} rowKey={(r) => `${r.line}`} pageSize={20} empty="Không có thay đổi nào" cols={[
                  { key: "l", header: "Dòng", num: true, cell: (r) => r.line },
                  { key: "c", header: "Mã", mobile: "title", cell: (r) => `${r.code} ${r.name}` },
                  { key: "a", header: "Kết quả", cell: (r) => <>{ACTION[r.action] ?? r.action}{r.message && <span className="block text-destructive">{r.message}</span>}</> },
                ]} />
              </div>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFile(null)} disabled={busy}>Đóng</Button>
            <Button
              disabled={busy || !data || data.created + data.updated === 0}
              onClick={async () => {
                setBusy(true);
                if (await act(() => send(file!, true), "Đã nhập danh mục dự thảo")) setFile(null);
                setBusy(false);
              }}
            >
              Ghi {data ? data.created + data.updated : 0} dòng dự thảo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
