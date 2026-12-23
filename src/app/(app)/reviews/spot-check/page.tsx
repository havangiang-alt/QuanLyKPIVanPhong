"use client";
import { Shuffle, SearchCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, MonthPick, Pick, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate, fmtDateTime, fmtRate } from "@/lib/labels";
import { addMonths, vnMonth } from "@/domain/time";
import type { spotCheckList } from "@/server/services/execution";

const RATES = [
  { value: "1", label: "100% – Đạt yêu cầu (xác nhận)" },
  { value: "0.7", label: "70% – Đạt phần lớn, còn thiếu sót nhỏ" },
  { value: "0.5", label: "50% – Đạt một phần" },
  { value: "0", label: "0% – Không đạt" },
];
const SAMPLE = 5;

type Item = Res<typeof spotCheckList>["items"][number];

function SpotCheck({ r }: { r: Item }) {
  return (
    <FormDialog
      label="Kiểm tra"
      icon={<SearchCheck />}
      variant="default"
      title="Kết quả kiểm tra thực tế"
      description={`${r.title}. Người thực hiện: ${r.assignment.fullName}, hạn ${fmtDate(r.dueAt)}, điểm giao ${fmt(r.assignment.assignedPoints)}. Hệ thống đã tự hoàn thành 100%.`}
      fields={[
        { name: "rate", label: "Mức hoàn thành thực tế", type: "select", required: true, value: "1", options: RATES },
        { name: "comment", label: "Kết quả kiểm tra tại hiện trường", type: "textarea", hint: "Bắt buộc khi hạ mức dưới 100%." },
      ]}
      submit="Lưu kết quả kiểm tra"
      done="Đã lưu kết quả kiểm tra"
      onSubmit={(v) => call("POST", `/reviews/${r.assignment.id}/spot-check`, { acceptanceRate: str(v.rate), comment: str(v.comment) })}
    >
      {(v) => str(v.rate) !== "" && <p className="rounded-md bg-muted px-3 py-2">Điểm đạt: <strong>{fmt(Number(r.assignment.assignedPoints) * Number(str(v.rate)))}</strong> = {fmt(r.assignment.assignedPoints)} × {fmtRate(str(v.rate))}</p>}
    </FormDialog>
  );
}

export default function SpotCheckPage() {
  const me = useMe();
  const [f, set] = useFilters({ dept: "", month: vnMonth(), checked: "", who: "" });
  const [sample, setSample] = useState<string[] | null>(null);
  const from = `${f.month}-01`;
  const to = new Date(new Date(`${addMonths(f.month, 1)}-01T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  const res = useApi<Res<typeof spotCheckList>>(`/reviews/spot-check${qs({ departmentId: f.dept, from, to, checked: f.checked })}`);
  const reset = (patch: Partial<typeof f>) => {
    setSample(null);
    set(patch);
  };
  return (
    <>
      <PageHeader title="Kiểm tra ngẫu nhiên" description="Việc của nhóm bật chế độ tự hoàn thành cuối ngày: nhân viên không cập nhật nên hệ thống ghi 100%. Kiểm tra tại hiện trường và hạ mức nếu thực tế không đạt." />
      <FilterBar>
        <DeptPick value={f.dept} onChange={(dept) => reset({ dept, who: "" })} all="Tất cả" />
        <MonthPick value={f.month} onChange={(month) => reset({ month })} />
        <Pick label="Tình trạng" value={f.checked} onChange={(checked) => reset({ checked })} options={[{ value: "", label: "Chưa kiểm tra" }, { value: "1", label: "Đã kiểm tra" }]} />
        <Pick label="Nhân viên" value={f.who} onChange={(who) => reset({ who })} all="Tất cả" options={[...new Map(res.data?.items.map((i) => [i.assignment.employeeId, i.assignment.fullName]))].map(([value, label]) => ({ value, label }))} />
      </FilterBar>
      <Load res={res}>
        {(d) => {
          const rows = d.items.filter((r) => !f.who || r.assignment.employeeId === f.who);
          const shown = sample ? rows.filter((r) => sample.includes(r.assignment.id)) : rows;
          return (
            <Section
              flush
              title={sample ? `Mẫu ngẫu nhiên ${shown.length}/${rows.length} việc` : `${rows.length} việc`}
              actions={!f.checked && rows.length > 0 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setSample([...rows].sort(() => Math.random() - 0.5).slice(0, SAMPLE).map((r) => r.assignment.id))}><Shuffle />Chọn ngẫu nhiên {Math.min(SAMPLE, rows.length)} việc</Button>
                  {sample && <Button size="sm" variant="ghost" onClick={() => setSample(null)}>Xem tất cả</Button>}
                </div>
              )}
            >
              {!f.checked && rows.length === 0 && <Notice className="m-4">Không có việc tự hoàn thành nào chờ kiểm tra trong tháng này.</Notice>}
              <DataTable
                rows={shown}
                rowKey={(r) => r.assignment.id}
                empty={f.checked ? "Chưa kiểm tra việc nào trong tháng này" : "Không có việc nào"}
                cols={[
                  { key: "t", header: "Công việc", mobile: "title", className: "min-w-56", cell: (r) => <><Link href={`/tasks/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link><span className="block text-xs font-normal text-muted-foreground">{r.jobCode} · {r.departmentName}</span></> },
                  { key: "n", header: "Nhân viên", sort: (r) => r.assignment.fullName, cell: (r) => r.assignment.fullName },
                  { key: "d", header: "Hạn", sort: (r) => r.dueAt, cell: (r) => fmtDate(r.dueAt) },
                  { key: "g", header: "Điểm giao", num: true, sort: (r) => Number(r.assignment.assignedPoints), cell: (r) => fmt(r.assignment.assignedPoints) },
                  { key: "r", header: "Mức hiện tại", cell: (r) => <>{fmtRate(r.assignment.rate)} {r.check.mode === "AUTO_DAILY" ? <Tag tone="wait">Tự hoàn thành</Tag> : <span className="block text-xs text-muted-foreground">{r.check.reviewer} kiểm tra {fmtDateTime(r.check.reviewedAt)}{r.check.comment ? `: ${r.check.comment}` : ""}</span>}</> },
                  { key: "x", header: "Thao tác", mobile: "bare", cell: (r) => (r.check.mode !== "AUTO_DAILY" ? null : r.assignment.employeeId === me.employeeId ? <span className="text-muted-foreground">Việc của chính anh/chị</span> : <SpotCheck r={r} />) },
                ]}
              />
            </Section>
          );
        }}
      </Load>
    </>
  );
}
