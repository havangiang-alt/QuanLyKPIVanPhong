"use client";
import { ClipboardCheck, PackageCheck } from "lucide-react";
import { use } from "react";
import { DataTable } from "@/components/app/data-table";
import { FormDialog, str } from "@/components/app/form-dialog";
import { ExportButtons } from "@/components/app/month-sheet";
import { Facts, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { GradeTag, ReportTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { act, call, type Res, useApi } from "@/lib/client";
import { DELIVERY, fmt, fmtDateTime, fmtKpi, fmtMonth, fmtNum, NOT_EVALUATED } from "@/lib/labels";
import type { getOfficial } from "@/server/services/accounting";

type Data = Res<typeof getOfficial>;
type Brief = Data["rows"][number];
const text = (b: Brief | null) => (!b ? "Không có trong bản này" : b.evaluation === "NOT_EVALUATED_VALID_ABSENCE" ? NOT_EVALUATED : `${fmtKpi(b.kpi)}%, loại ${b.grade} (đạt ${fmt(b.awarded)} / tối thiểu ${fmt(b.target)})`);

export default function OfficialReport({ params }: { params: Promise<{ id: string }> }) {
  const me = useMe();
  const id = use(params).id;
  const res = useApi<Data>(`/official-reports/${id}`);
  return (
    <Load res={res}>
      {(r) => (
        <>
          <PageHeader
            back={{ href: "/accounting", label: "Báo cáo chính thức" }}
            title={`${r.reportCode}: ${r.departmentName}, tháng ${fmtMonth(r.month)}`}
            description={<span className="flex flex-wrap items-center gap-2"><ReportTag value={r.status} /> Phê duyệt bởi {r.approvedBy} lúc {fmtDateTime(r.lockedAt)}</span>}
          >
            <ExportButtons id={r.id} locked />
            {me.can.accounting && !r.mine && <Button size="sm" onClick={() => act(() => call("POST", `/official-reports/${r.id}/acknowledge`), "Đã xác nhận tiếp nhận")}><PackageCheck /> Xác nhận tiếp nhận</Button>}
            {me.can.accounting && r.mine && (
              <FormDialog
                label="Cập nhật xử lý"
                icon={<ClipboardCheck />}
                variant="default"
                title="Tình trạng xử lý của Kế toán"
                fields={[
                  { name: "status", label: "Tình trạng", type: "select", required: true, value: r.mine.processingStatus, options: Object.entries(DELIVERY).map(([value, label]) => ({ value, label })) },
                  { name: "note", label: "Ghi chú", type: "textarea", value: r.mine.note ?? "", hint: "Bắt buộc khi chọn Không cần điều chỉnh." },
                ]}
                done="Đã cập nhật"
                onSubmit={(v) => call("POST", `/official-reports/${r.id}/processing`, { status: str(v.status), note: str(v.note) })}
              />
            )}
          </PageHeader>
          {r.status === "SUPERSEDED" && <Notice tone="wait" title="Bản này đã được thay thế">Dùng phiên bản mới nhất cho kỳ này. Nội dung bản cũ được giữ nguyên để đối chiếu.</Notice>}
          {r.needsReconciliation && <Notice tone="bad" title="Cần đối chiếu với kỳ lương đã xử lý">Kế toán đã xử lý bản {r.replacesReportCode}. Kiểm tra các thay đổi bên dưới; phần mềm không tự điều chỉnh lương.</Notice>}
          {r.replacesReportCode && (
            <Section title={`Thay đổi so với ${r.replacesReportCode}`} description={r.revisionReason ?? undefined} flush>
              <DataTable rows={r.changes} rowKey={(c) => c.employeeId} empty="Không có thay đổi về kết quả" cols={[
                { key: "n", header: "Nhân viên", mobile: "title", cell: (c) => `${c.fullName} (${c.employeeCode})` },
                { key: "b", header: "Bản trước", cell: (c) => text(c.before) },
                { key: "a", header: "Bản này", cell: (c) => <strong>{text(c.after)}</strong> },
              ]} />
            </Section>
          )}
          <Section title="Kết quả" flush>
            <DataTable rows={r.rows} rowKey={(x) => x.employeeId} pageSize={100} cols={[
              { key: "n", header: "Nhân viên", mobile: "title", sort: (x) => x.employeeCode, cell: (x) => <><span className="font-medium">{x.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{x.employeeCode}, {x.jobTitle}</span></> },
              { key: "t", header: "Điểm tối thiểu", num: true, cell: (x) => fmt(x.target) },
              { key: "a", header: "Điểm đạt", num: true, cell: (x) => fmt(x.awarded) },
              { key: "k", header: "KPI (%)", num: true, cell: (x) => <strong>{fmtKpi(x.kpi)}</strong> },
              { key: "g", header: "Xếp loại", cell: (x) => <GradeTag grade={x.grade} evaluation={x.evaluation} /> },
            ]} />
          </Section>
          <Section title="Thông tin phát hành">
            <Facts items={[["Chính sách", `${r.policy.code}, phiên bản ${r.policy.versionNo}`], ["Ngưỡng xếp loại", `A từ ${fmtNum(r.policy.aMin)}%, B từ ${fmtNum(r.policy.bMin)}%`], ["Số nhân viên", r.totals.employees], ["Mã kiểm tra nội dung (SHA-256)", <span key="h" className="break-all">{r.sha256}</span>]]} />
          </Section>
        </>
      )}
    </Load>
  );
}
