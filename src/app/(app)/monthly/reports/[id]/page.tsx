"use client";
import { LockKeyhole, LockKeyholeOpen, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use } from "react";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Blockers, ExportButtons, MonthTable, PolicyNote } from "@/components/app/month-sheet";
import { Facts, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { ReportTag } from "@/components/app/status";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDateTime, fmtMonth } from "@/lib/labels";
import type { getReport } from "@/server/services/monthly";

type Report = Res<typeof getReport>;

export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const res = useApi<Report>(`/monthly/reports/${use(params).id}`);
  return <Load res={res}>{(r) => <Body r={r} />}</Load>;
}

function Body({ r }: { r: Report }) {
  const me = useMe();
  const router = useRouter();
  const note = useReasonField({ label: "Ghi chú phê duyệt" });
  const back = useReasonField({ required: true, label: "Lý do trả lại" });
  const reopen = useReasonField({ required: true, label: "Lý do hiệu chỉnh" });
  const locked = r.status === "LOCKED";
  const t = r.sheet.totals;
  return (
    <>
      <PageHeader
        back={me.can.approve ? { href: `/monthly/approval?month=${r.performanceMonth}`, label: "Phê duyệt và khóa" } : { href: `/monthly/department?month=${r.performanceMonth}&dept=${r.departmentId}`, label: "Bảng KPI bộ phận" }}
        title={`KPI tháng ${fmtMonth(r.performanceMonth)} – ${r.departmentName}`}
        description={<span className="flex flex-wrap items-center gap-2"><ReportTag value={r.status} /> {r.reportCode}</span>}
      >
        {me.can.approve && r.status === "SUBMITTED" && (
          <>
            <FormDialog label="Trả lại" icon={<Undo2 />} title="Trả lại bảng KPI" fields={[back]} submit="Trả lại" done="Đã trả lại bộ phận" onSubmit={(v) => call("POST", `/monthly/reports/${r.id}/return`, { reason: str(v.reason) })} />
            <FormDialog
              label="Phê duyệt và khóa"
              icon={<LockKeyhole />}
              variant="default"
              disabled={r.sheet.blockers.length > 0}
              title={`Phê duyệt và khóa KPI tháng ${fmtMonth(r.performanceMonth)}`}
              description={`${r.departmentName}: ${t.employees} nhân sự, loại A ${t.A}, B ${t.B}, C ${t.C}. Sau khi khóa, số liệu tháng không sửa được; muốn thay đổi phải lập bản hiệu chỉnh.`}
              fields={[note]}
              submit="Phê duyệt và khóa"
              done="Đã phê duyệt và khóa KPI tháng"
              onSubmit={(v) => call("POST", `/monthly/reports/${r.id}/approve-lock`, { expectedHash: r.hash, note: str(v.reason) })}
            >
              {() => r.sheet.warnings.map((w) => <Notice key={w} tone="wait" className="mb-0">{w}</Notice>)}
            </FormDialog>
          </>
        )}
        {me.can.approve && locked && (
          <FormDialog
            label="Lập bản hiệu chỉnh"
            icon={<LockKeyholeOpen />}
            title="Mở khóa có kiểm soát"
            description="Hệ thống tạo phiên bản mới để chỉnh sửa và duyệt lại. Bản đang khóa vẫn có hiệu lực cho tới khi bản mới được khóa, và được giữ nguyên trong lịch sử."
            fields={[reopen]}
            submit="Lập bản hiệu chỉnh"
            done="Đã lập bản hiệu chỉnh"
            onSubmit={(v) => call("POST", `/monthly/reports/${r.id}/revision`, { reason: str(v.reason) })}
            after={(x) => router.push(`/monthly/reports/${(x as { id: string }).id}`)}
          />
        )}
        <ExportButtons id={r.id} locked={locked} reason={r.status === "SUPERSEDED" ? "Bản này đã được thay thế; xuất từ phiên bản hiện hành" : undefined} />
      </PageHeader>
      {r.status === "SUPERSEDED" && <Notice tone="wait" title="Phiên bản đã được thay thế">Chỉ dùng để tra cứu. Xem phiên bản hiện hành ở cuối trang.</Notice>}
      {r.status === "RETURNED" && <Notice tone="bad" title={`Đã trả lại lúc ${fmtDateTime(r.returnedAt)}`}>{r.returnReason}</Notice>}
      {!r.isOfficial && <Blockers items={r.sheet.blockers} />}
      {!r.isOfficial && r.sheet.warnings.map((w) => <Notice key={w} tone="wait">{w}</Notice>)}
      <Section title="Bảng KPI" flush><MonthTable sheet={r.sheet} official={r.isOfficial} notes={r.employeeNotes} /></Section>
      <Section title="Trình và phê duyệt">
        <Facts
          items={[
            ["Người trình", r.submittedBy ? `${r.submittedBy}, ${fmtDateTime(r.submittedAt)}` : null],
            ["Người phê duyệt", r.approvedBy ? `${r.approvedBy}, ${fmtDateTime(r.approvedAt)}` : null],
            ["Nhận xét của bộ phận", r.managerNote],
            ["Ghi chú phê duyệt", r.approvalNote],
            ...(r.revisionReason ? [["Lý do hiệu chỉnh", r.revisionReason] as [string, string]] : []),
            ...(r.sha256 ? [["Mã kiểm tra toàn vẹn (SHA-256)", <code key="h" className="text-xs break-all">{r.sha256}</code>] as [string, React.ReactNode]] : []),
          ]}
        />
      </Section>
      <PolicyNote sheet={r.sheet} />
      <div className="grid gap-x-5 md:grid-cols-2 print:hidden">
        <Section title="Các phiên bản">
          <ul className="space-y-2">
            {r.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2">
                {v.id === r.id ? <strong>{v.reportCode}</strong> : <Link href={`/monthly/reports/${v.id}`} className="text-primary hover:underline">{v.reportCode}</Link>}
                <ReportTag value={v.status} />
                {v.lockedAt && <span className="text-xs text-muted-foreground">khóa {fmtDateTime(v.lockedAt)}</span>}
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Lịch sử xuất tệp">
          {r.exports.length ? (
            <ul className="space-y-1.5">{r.exports.map((e, i) => <li key={i}>{e.format.toUpperCase()}: {e.by}, {fmtDateTime(e.at)}</li>)}</ul>
          ) : <p className="text-muted-foreground">Chưa xuất tệp nào.</p>}
        </Section>
      </div>
    </>
  );
}
