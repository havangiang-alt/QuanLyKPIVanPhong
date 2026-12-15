"use client";
import { FileDown } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, MonthPick, Pick, thisWeek, useFilters, WeekPick } from "@/components/app/filters";
import { Load, PageHeader, Section } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { vnMonth } from "@/domain/time";
import { download, type Json, qs, useApi } from "@/lib/client";
import { fmt, fmtDateTime } from "@/lib/labels";
import type { TableData } from "@/server/render";

const KINDS = [
  { value: "weekly-progress", label: "Tiến độ công việc tuần" },
  { value: "monthly-kpi", label: "KPI tháng toàn công ty" },
  { value: "grades", label: "Xếp loại A/B/C" },
  { value: "overdue", label: "Công việc chậm hạn" },
  { value: "pending-reviews", label: "Công việc chưa nghiệm thu" },
  { value: "appeals", label: "Khiếu nại" },
];

type Row = Record<string, string | number | null | undefined>;

export default function Reports() {
  const [f, set] = useFilters({ kind: "weekly-progress", dept: "", month: vnMonth(), week: thisWeek() });
  const weekly = f.kind === "weekly-progress";
  const q = (format?: string) => `/reports${qs({ kind: f.kind, departmentId: f.dept, month: f.month, weekStart: weekly ? f.week : "", format })}`;
  const res = useApi<Json<TableData>>(q());
  return (
    <>
      <PageHeader title="Báo cáo" description="Bảng KPI tháng có chữ ký phê duyệt gửi Kế toán: mở bảng KPI đã khóa của từng bộ phận rồi xuất PDF, Excel hoặc CSV.">
        {["pdf", "xlsx", "csv"].map((x) => <Button key={x} variant="outline" onClick={() => download(q(x))}><FileDown /> {x.toUpperCase()}</Button>)}
      </PageHeader>
      <FilterBar>
        <Pick label="Loại báo cáo" value={f.kind} onChange={(kind) => set({ kind })} options={KINDS} />
        {weekly ? <WeekPick value={f.week} onChange={(week) => set({ week })} /> : <MonthPick value={f.month} onChange={(month) => set({ month })} />}
        <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" />
      </FilterBar>
      <Load res={res}>
        {(t) => (
          <Section title={t.title} description={t.subtitle.join(" · ")} flush>
            <DataTable<Row>
              rows={t.rows.map((r, i) => ({ ...r, __i: String(i) }) as Row)}
              rowKey={(r) => String(r.__i)}
              empty="Không có dữ liệu cho lựa chọn này"
              cols={t.columns.map((c, i) => ({
                key: c.key,
                header: c.label,
                num: c.type === "num",
                mobile: i === 0 ? ("title" as const) : undefined,
                sort: (r) => (c.type === "num" && r[c.key] != null ? Number(r[c.key]) : r[c.key]),
                cell: (r) => { const v = r[c.key]; return v === null || v === undefined || v === "" ? "—" : c.type === "num" ? fmt(v) : c.type === "datetime" ? fmtDateTime(String(v)) : /^[A-Z0-9.-]+$/.test(String(v)) ? <span className="whitespace-nowrap">{v}</span> : v; },
              }))}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
