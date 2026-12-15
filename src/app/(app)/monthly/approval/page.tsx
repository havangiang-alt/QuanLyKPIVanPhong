"use client";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { FilterBar, MonthPick, useFilters } from "@/components/app/filters";
import { Blockers } from "@/components/app/month-sheet";
import { Load, PageHeader, Section } from "@/components/app/page";
import { ReportTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { vnMonth } from "@/domain/time";
import { type Json, qs, type Res, useApi } from "@/lib/client";
import { fmtDate, fmtDateTime, fmtMonth } from "@/lib/labels";
import type { listReports, monthOverview } from "@/server/services/monthly";

type Row = Omit<Json<Awaited<ReturnType<typeof monthOverview>>>[number], "sheet" | "totals"> & { totals: Record<string, number | null> };

export default function Approval() {
  const [f, set] = useFilters({ month: vnMonth() });
  const res = useApi<{ month: string; items: Row[] }>(`/monthly/overview${qs({ month: f.month })}`);
  const all = useApi<Res<typeof listReports>>("/monthly/reports");
  return (
    <>
      <PageHeader title="Phê duyệt và khóa KPI tháng" description="Mở từng bộ phận để xem bảng điểm, sau đó phê duyệt và khóa hoặc trả lại." />
      <FilterBar><MonthPick value={f.month} onChange={(month) => set({ month })} /></FilterBar>
      <Load res={res}>
        {(d) => (
          <>
            <Section title={`Tháng ${fmtMonth(f.month)}`} flush>
              <DataTable
                rows={d.items}
                rowKey={(r) => r.departmentId}
                cols={[
                  { key: "d", header: "Bộ phận", mobile: "title", cell: (r) => <span className="font-medium">{r.departmentName}</span> },
                  { key: "s", header: "Tình trạng", cell: (r) => <ReportTag value={r.report?.status ?? "NONE"} /> },
                  { key: "p", header: "Người trình", cell: (r) => (r.report?.submittedAt ? `${r.report.submittedBy}, ${fmtDateTime(r.report.submittedAt)}` : "—") },
                  { key: "e", header: "Nhân sự", num: true, cell: (r) => r.totals.employees },
                  { key: "n", header: "Chưa đủ điều kiện", num: true, cell: (r) => (r.isOfficial ? 0 : r.totals.notReady) },
                  { key: "g", header: "A / B / C", num: true, cell: (r) => (r.isOfficial ? `${r.totals.A} / ${r.totals.B} / ${r.totals.C}` : <span className="text-muted-foreground">chưa khóa</span>) },
                  { key: "b", header: "Điều kiện còn thiếu", num: true, cell: (r) => (r.isOfficial ? "—" : r.blockers.length) },
                  { key: "x", header: "Thao tác", mobile: "bare", cell: (r) => (
                    <Button asChild size="sm" variant={r.report?.status === "SUBMITTED" ? "default" : "outline"}>
                      <Link href={r.report ? `/monthly/reports/${r.report.id}` : `/monthly/department${qs({ month: f.month, dept: r.departmentId })}`}>{r.report?.status === "SUBMITTED" ? "Xem và phê duyệt" : "Xem"}</Link>
                    </Button>
                  ) },
                ]}
              />
            </Section>
            {d.items.filter((r) => r.blockers.length).map((r) => <Blockers key={r.departmentId} items={r.blockers} title={r.departmentName} />)}
          </>
        )}
      </Load>
      <Load res={all}>
        {(d) => (
          <Section title="Tất cả bảng KPI đã lập" flush>
            <DataTable
              rows={d.items.filter((x) => x !== null)}
              rowKey={(r) => r.id}
              empty="Chưa có bảng KPI nào"
              cols={[
                { key: "c", header: "Mã báo cáo", mobile: "title", sort: (r) => r.reportCode, cell: (r) => <Link className="font-medium text-primary hover:underline" href={`/monthly/reports/${r.id}`}>{r.reportCode}</Link> },
                { key: "m", header: "Tháng", sort: (r) => r.performanceMonth, cell: (r) => fmtMonth(r.performanceMonth) },
                { key: "d", header: "Bộ phận", sort: (r) => r.departmentName, cell: (r) => r.departmentName },
                { key: "v", header: "Phiên bản", num: true, cell: (r) => r.reportVersion },
                { key: "s", header: "Tình trạng", sort: (r) => r.status, cell: (r) => <ReportTag value={r.status} /> },
                { key: "a", header: "Phê duyệt", cell: (r) => (r.approvedAt ? `${r.approvedBy}, ${fmtDate(r.approvedAt)}` : "—") },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
