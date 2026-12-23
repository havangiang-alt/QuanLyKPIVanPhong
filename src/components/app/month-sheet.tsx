"use client";
import { Eye, FileDown, Lock, Printer, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { download, type Json } from "@/lib/client";
import { ADJUSTMENT_KIND, APPROVAL, autoReviewText, EXCEPTION_STATUS, EXCEPTION_TYPE, fmt, fmtDate, fmtKpi, fmtMonth, fmtNum, fmtRate, RESOLUTION, TASK_STATUS } from "@/lib/labels";
import type { MonthSheet } from "@/server/services/monthly";
import { DataTable } from "./data-table";
import { Notice, Section } from "./page";
import { GradeTag, Tag } from "./status";

export type Sheet = Json<MonthSheet>;
type Row = Sheet["rows"][number];

const bands = (p: Sheet["policy"]) => `Loại A từ ${fmtNum(p.aMin)}; B từ ${fmtNum(p.bMin)} đến dưới ${fmtNum(p.aMin)}; C dưới ${fmtNum(p.bMin)}.`;
export const formulaText = (p: Sheet["policy"]) =>
  Number(p.bonusCap) + Number(p.penaltyCap) === 0
    ? `KPI = 100 × điểm đạt ÷ điểm tối thiểu, không giới hạn ở 100. ${bands(p)}`
    : `KPI = 100 × điểm đạt ÷ điểm tối thiểu + điểm cộng (tối đa ${fmtNum(p.bonusCap)}) − điểm trừ (tối đa ${fmtNum(p.penaltyCap)}), không thấp hơn 0. ${bands(p)}`;

/** Bảng KPI tháng theo mẫu UI-12/13/14. official = lấy từ bản đã khóa. */
export function MonthTable({ sheet, official, notes }: { sheet: Sheet; official: boolean; notes?: Record<string, string> }) {
  const t = sheet.totals;
  const adjustable = Number(sheet.policy.bonusCap) + Number(sheet.policy.penaltyCap) > 0;
  const index = new Map(sheet.rows.map((r, i) => [r.employeeId, i + 1]));
  return (
    <DataTable
      rows={sheet.rows}
      rowKey={(r) => r.employeeId}
      pageSize={100}
      caption={`Bảng KPI tháng ${fmtMonth(sheet.month)} – ${sheet.departmentName}`}
      empty="Không có nhân sự trong kỳ"
      cols={[
        { key: "i", header: "STT", num: true, mobile: "hide", cell: (r) => index.get(r.employeeId) },
        { key: "n", header: "Nhân viên", mobile: "title", className: "min-w-40", sort: (r) => r.employeeCode, cell: (r) => <><span className="font-medium">{r.fullName}</span><span className="block text-xs font-normal text-muted-foreground"><span className="whitespace-nowrap">{r.employeeCode}</span> · {r.jobTitle}</span></> },
        { key: "t", header: "Tối thiểu (T)", num: true, cell: (r) => (r.target ? fmt(r.target) : <span className="text-muted-foreground">{r.evaluation === "NOT_EVALUATED_VALID_ABSENCE" ? "—" : "chưa duyệt"}</span>) },
        { key: "g", header: "Điểm giao (G)", num: true, cell: (r) => fmt(r.assignedPoints) },
        { key: "a", header: "Điểm đạt (A)", num: true, cell: (r) => fmt(r.awardedPoints) },
        { key: "r", header: "A/T (%)", num: true, cell: (r) => fmtKpi(r.rawRate) },
        ...(adjustable ? [{ key: "b", header: "Cộng / trừ", num: true, cell: (r: Row) => `+${fmtNum(r.bonus)} / −${fmtNum(r.penalty)}` }] : []),
        { key: "k", header: "KPI (%)", num: true, cell: (r) => <strong>{fmtKpi(r.kpi)}</strong> },
        { key: "l", header: "Xếp loại", cell: (r) => <span className="inline-block w-min max-md:w-auto"><GradeTag grade={r.grade} official={official} evaluation={r.evaluation} /></span> },
        {
          key: "s",
          header: "Tình trạng",
          className: "min-w-40",
          cell: (r) => (
            <span className="flex flex-wrap gap-1">
              {official ? <Tag tone="lock" icon={Lock}>Đã khóa</Tag> : r.blocked ? <Tag tone="wait">Chưa đủ điều kiện</Tag> : <Tag tone="good">Đủ điều kiện</Tag>}
              {r.openExceptions > 0 && <Tag tone="wait" icon={ShieldAlert}>{r.openExceptions} ngoại lệ chờ</Tag>}
              {r.openAppeals > 0 && <Tag tone="wait" icon={ShieldAlert}>{r.openAppeals} khiếu nại mở</Tag>}
              {r.exceptionNote && <span className="block w-full text-xs text-muted-foreground">{r.exceptionNote}</span>}
              {r.groupSlices && <span className="block w-full text-xs text-muted-foreground">{r.groupSlices.map((g) => `${g.departmentName} ${fmtDate(g.from)}–${fmtDate(g.to)}: giao ${fmt(g.assignedPoints)}, đạt ${fmt(g.awardedPoints)}`).join("; ")}</span>}
              {notes?.[r.employeeId] && <span className="block w-full text-xs">Nhận xét: {notes[r.employeeId]}</span>}
            </span>
          ),
        },
        { key: "x", header: "Chi tiết", mobile: "bare", className: "print:hidden", cell: (r) => <ScoreDetail r={r} policy={sheet.policy} month={sheet.month} /> },
      ]}
      footer={
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <span>Tổng nhân sự: <strong>{t.employees}</strong></span>
          {!official && <span>Chưa đủ điều kiện: <strong>{t.notReady}</strong></span>}
          <span>Loại A: <strong>{t.A}</strong></span>
          <span>Loại B: <strong>{t.B}</strong></span>
          <span>Loại C: <strong>{t.C}</strong></span>
          {!official && <span className="text-muted-foreground">(xếp loại tạm tính)</span>}
        </p>
      }
    />
  );
}

export function TaskLines({ r }: { r: Row }) {
  return (
    <DataTable
      rows={r.tasks}
      rowKey={(t) => t.assignmentId}
      pageSize={100}
      empty="Chưa có việc ghi điểm trong tháng"
      cols={[
        { key: "j", header: "Công việc", mobile: "title", className: "min-w-48", cell: (t) => <>{t.title}<span className="block text-xs font-normal text-muted-foreground">{t.jobCode} (phiên bản {t.jobVersion}){t.scopeKey ? ` · ${t.scopeKey}` : ""}</span></> },
        { key: "d", header: "D", num: true, cell: (t) => t.complexity },
        ...(r.tasks.some((t) => Number(t.unitQuantity) !== 1) ? [{ key: "u", header: "U", num: true, cell: (t: Row["tasks"][number]) => fmtNum(t.unitQuantity) }] : []),
        { key: "q", header: "Q", num: true, cell: (t) => fmtNum(t.scaleFactor) },
        { key: "s", header: "Tỷ phần", num: true, cell: (t) => fmtRate(t.allocationShare) },
        { key: "g", header: "Điểm giao", num: true, cell: (t) => fmt(t.assignedPoints) },
        { key: "r", header: "Nghiệm thu", num: true, cell: (t) => fmtRate(t.rate) },
        { key: "a", header: "Điểm đạt", num: true, cell: (t) => fmt(t.awardedPoints) },
        { key: "t", header: "Trạng thái", cell: (t) => <>{TASK_STATUS[t.status] ?? t.status}{(t.acceptanceMode === "AUTO_NO_EXCEPTION" || t.acceptanceMode === "AUTO_DAILY") && <span className="block text-xs text-muted-foreground">{autoReviewText(t.acceptanceMode)}</span>}{t.submittedLate && <span className="block text-xs text-muted-foreground">Nộp sau hạn</span>}</> },
      ]}
    />
  );
}

export function Extras({ r }: { r: Row }) {
  if (!r.adjustments.length && !r.exceptions.length) return null;
  return (
    <ul className="space-y-2">
      {r.adjustments.map((a, i) => (
        <li key={`a${i}`} className="border-l-2 pl-3">
          <span className="font-medium">{ADJUSTMENT_KIND[a.kind]} {fmtNum(a.amount)}</span>: {a.reason}
          <span className="block text-xs text-muted-foreground">Căn cứ: {a.sourceRef}. Duyệt: {a.approvedBy ?? "—"}</span>
        </li>
      ))}
      {r.exceptions.map((e, i) => (
        <li key={`e${i}`} className="border-l-2 pl-3">
          <span className="font-medium">Ngoại lệ {EXCEPTION_TYPE[e.type]}</span> ({EXCEPTION_STATUS[e.status] ?? APPROVAL[e.status]}): {e.reason}
          {e.decision && <span className="block">Quyết định: {e.resolution ? `${RESOLUTION[e.resolution]}. ` : ""}{e.decision}{e.newTarget && e.oldTarget !== e.newTarget ? ` (T: ${fmt(e.oldTarget)} → ${fmt(e.newTarget)})` : ""}</span>}
        </li>
      ))}
    </ul>
  );
}

function ScoreDetail({ r, policy, month }: { r: Row; policy: Sheet["policy"]; month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Chi tiết KPI ${r.fullName}`}><Eye /> Xem</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-5xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{r.fullName} ({r.employeeCode}), tháng {fmtMonth(month)}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground">{formulaText(policy)}</p>
        <div className="rounded-md border"><TaskLines r={r} /></div>
        <Extras r={r} />
      </DialogContent>
    </Dialog>
  );
}

/** Dự báo là ước tính, không phải kết quả và không dùng để xếp loại. */
export function Forecast({ rows, names }: { rows: { employeeId: string; earnedOnly: string; withPending: string; withAll: string }[]; names: Map<string, string> }) {
  if (!rows.length) return null;
  return (
    <Section title="Dự báo cuối tháng" description="DỰ BÁO, không phải kết quả. Giả định các việc còn lại đều được nghiệm thu 100%." flush>
      <DataTable
        rows={rows}
        rowKey={(r) => r.employeeId}
        pageSize={50}
        cols={[
          { key: "n", header: "Nhân viên", mobile: "title", cell: (r) => names.get(r.employeeId) ?? "" },
          { key: "a", header: "Chỉ điểm đã đạt", num: true, cell: (r) => `${fmtKpi(r.earnedOnly)}%` },
          { key: "b", header: "Thêm việc chờ nghiệm thu", num: true, cell: (r) => `${fmtKpi(r.withPending)}%` },
          { key: "c", header: "Thêm mọi việc đang mở", num: true, cell: (r) => `${fmtKpi(r.withAll)}%` },
        ]}
      />
    </Section>
  );
}

export function Blockers({ items, title = "Chưa thể khóa KPI tháng" }: { items: { code: string; message: string; link?: string; employeeId?: string }[]; title?: string }) {
  if (!items.length) return null;
  return (
    <Notice tone="wait" title={`${title}: còn ${items.length} điều kiện`}>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        {items.map((b, i) => <li key={i}>{b.link ? <Link href={b.link} className="underline">{b.message}</Link> : b.message}</li>)}
      </ul>
    </Notice>
  );
}

export function ExportButtons({ id, locked, reason }: { id: string | null; locked: boolean; reason?: string }) {
  return (
    <>
      {(["pdf", "xlsx", "csv"] as const).map((f) => (
        <Button key={f} size="sm" variant="outline" disabled={!locked || !id} title={locked ? undefined : (reason ?? "Chỉ xuất được sau khi KPI tháng đã khóa")} onClick={() => download(`/monthly/reports/${id}/export?format=${f}`)}>
          <FileDown /> {f.toUpperCase()}
        </Button>
      ))}
      <Button size="sm" variant="outline" disabled={!locked} onClick={() => window.print()} title={locked ? "In bảng đang xem" : "Chỉ in bản chính thức sau khi khóa"}><Printer /> In</Button>
    </>
  );
}

export const PolicyNote = ({ sheet }: { sheet: Sheet }) => (
  <Section title="Cách tính">
    <p>{formulaText(sheet.policy)}</p>
    <p className="mt-1 text-muted-foreground">Chính sách {sheet.policy.code}, phiên bản {sheet.policy.versionNo}{sheet.policy.approved ? `, hiệu lực từ tháng ${fmtMonth(sheet.policy.effectiveFromMonth)}` : " (chưa được phê duyệt)"}. Tỷ lệ hiển thị được cắt bớt ở 2 số lẻ, không làm tròn lên.</p>
  </Section>
);
