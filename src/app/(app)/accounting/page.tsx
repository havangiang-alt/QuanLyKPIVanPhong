"use client";
import { PackageCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { FilterBar, monthOptions, Pick, useFilters } from "@/components/app/filters";
import { Load, PageHeader, Section } from "@/components/app/page";
import { DeliveryTag, ReportTag, Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { act, call, qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime, fmtMonth } from "@/lib/labels";
import type { listOfficial } from "@/server/services/accounting";

export default function Accounting() {
  const [f, set] = useFilters({ month: "" });
  const res = useApi<Res<typeof listOfficial>>(`/official-reports${qs({ month: f.month })}`);
  return (
    <>
      <PageHeader title="Báo cáo KPI chính thức" description="Chỉ gồm báo cáo lãnh đạo đã phê duyệt và khóa. Mỗi phiên bản phải được Kế toán xác nhận riêng. Phần mềm không tính lương." />
      <FilterBar><Pick label="Tháng" value={f.month} onChange={(month) => set({ month })} all="Tất cả" options={monthOptions(undefined, 18, 0)} /></FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(r) => r.id}
              empty="Chưa có báo cáo nào được phát hành"
              cols={[
                { key: "c", header: "Báo cáo", mobile: "title", sort: (r) => r.reportCode, cell: (r) => <><Link href={`/accounting/${r.id}`} className="font-medium text-primary hover:underline">{r.reportCode}</Link><span className="block text-xs font-normal text-muted-foreground">{r.departmentName}, tháng {fmtMonth(r.month)}, phiên bản {r.version}</span></> },
                { key: "s", header: "Hiệu lực", cell: (r) => <><ReportTag value={r.status} />{r.revisionReason && <span className="mt-1 block text-muted-foreground">Lý do thay thế: {r.revisionReason}</span>}</> },
                { key: "a", header: "Phê duyệt", cell: (r) => <>{r.approvedBy}<span className="block text-xs text-muted-foreground">{fmtDateTime(r.lockedAt)}</span></> },
                { key: "d", header: "Kế toán tiếp nhận", className: "min-w-52", cell: (r) => (
                  <span className="flex flex-col gap-1">
                    {r.needsReconciliation && !r.deliveries.some((x) => x.processingStatus !== "NOT_PROCESSED") && <Tag tone="bad" icon={TriangleAlert}>Bản trước đã xử lý, cần đối chiếu</Tag>}
                    {r.deliveries.length ? r.deliveries.map((x) => <span key={x.id}><DeliveryTag value={x.processingStatus} /> <span className="text-xs text-muted-foreground">{x.accountantName}, nhận {fmtDateTime(x.acknowledgedAt)}</span></span>) : <span className="text-muted-foreground">Chưa xác nhận</span>}
                  </span>
                ) },
                ...(d.canAcknowledge ? [{ key: "x", header: "Thao tác", mobile: "bare" as const, cell: (r: Res<typeof listOfficial>["items"][number]) => (r.mine ? null : <Button size="sm" onClick={() => act(() => call("POST", `/official-reports/${r.id}/acknowledge`), "Đã xác nhận tiếp nhận")}><PackageCheck /> Xác nhận tiếp nhận</Button>) }] : []),
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
