"use client";
import { CalendarClock, CheckCheck, Eye } from "lucide-react";
import Link from "next/link";
import { Meter } from "@/components/app/charts";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, thisWeek, useFilters, WeekPick } from "@/components/app/filters";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { PriorityTag, Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { addDays } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime, fmtKpi, fmtMonth } from "@/lib/labels";
import type { workload } from "@/server/services/coordination";

type Data = Res<typeof workload>;
type Row = Data["items"][number];

export default function Workload() {
  const me = useMe();
  const [f, set] = useFilters({ week: thisWeek(), dept: "" });
  const res = useApi<Data>(`/workload${qs({ weekStart: f.week, departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title="Điều phối tải việc" description="So điểm đã giao với điểm tối thiểu của từng người và các việc trùng hạn. Số liệu chỉ để tham khảo khi điều phối, không tự đổi điểm hay mục tiêu." />
      <FilterBar>
        <WeekPick value={f.week} onChange={(week) => set({ week })} />
        <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả nhóm" />
      </FilterBar>
      <Load res={res}>
        {(d) => {
          const flagged = d.items.filter((x) => x.overload.length);
          return (
            <>
              {flagged.length > 0 && (
                <Section title={`Nhân viên báo quá tải (${flagged.length})`} flush>
                  <ul className="divide-y">
                    {flagged.flatMap((e) => e.overload.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1 basis-64"><p className="font-medium">{e.fullName} ({e.departmentName})</p><p>{o.reason}</p><p className="text-xs text-muted-foreground">Gửi {fmtDateTime(o.createdAt)}, {e.openTasks.length} việc đang mở</p></div>
                        {me.can.manage && !me.can.approve && (
                          <div className="flex flex-wrap gap-2">
                            <Replan e={e} week={f.week} overloadId={o.id} />
                            <FormDialog
                              label="Kết luận"
                              icon={<CheckCheck />}
                              variant="default"
                              title={`Phản hồi báo quá tải của ${e.fullName}`}
                              fields={[
                                { name: "ok", label: "Kết luận", type: "select", required: true, options: [{ value: "1", label: "Đã điều phối xong" }, { value: "0", label: "Giữ nguyên kế hoạch" }] },
                                { name: "note", label: "Nội dung phản hồi", type: "textarea", required: true },
                              ]}
                              submit="Gửi phản hồi"
                              done="Đã phản hồi nhân viên"
                              onSubmit={(v) => call("POST", `/overload-requests/${o.id}/decide`, { resolved: str(v.ok) === "1", note: str(v.note) })}
                            />
                          </div>
                        )}
                      </li>
                    )))}
                  </ul>
                </Section>
              )}
              <Section flush title={`Tải việc, tháng ${fmtMonth(d.month)}`}>
                <DataTable
                  rows={d.items}
                  rowKey={(e) => e.id}
                  pageSize={50}
                  empty="Chưa có nhân viên trong phạm vi"
                  cols={[
                    { key: "n", header: "Nhân viên", mobile: "title", sort: (e) => e.employeeCode, cell: (e) => <><span className="font-medium">{e.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{e.departmentName}, {e.jobTitle}</span></> },
                    { key: "w", header: "Điểm giao tuần", num: true, sort: (e) => Number(e.weekPoints), cell: (e) => fmt(e.weekPoints) },
                    { key: "m", header: "Điểm giao tháng", num: true, sort: (e) => Number(e.monthPoints), cell: (e) => fmt(e.monthPoints) },
                    { key: "t", header: "Tối thiểu tháng", num: true, cell: (e) => (e.target ? fmt(e.target) : <span className="text-muted-foreground">chưa duyệt</span>) },
                    { key: "r", header: "Giao so với tối thiểu", className: "min-w-40", sort: (e) => (e.ratio ? Number(e.ratio) : null), cell: (e) => (e.target ? <><Meter value={e.monthPoints} max={e.target} label={`Đã giao ${fmt(e.monthPoints)} trên ${fmt(e.target)} điểm`} /><span className="text-xs text-muted-foreground">{fmtKpi(e.ratio)}%</span></> : null) },
                    { key: "s", header: "Tín hiệu", cell: (e) => <span className="flex flex-wrap gap-1">{e.overload.length > 0 && <Tag tone="bad">Báo quá tải</Tag>}{e.overdue > 0 && <Tag tone="bad">{e.overdue} việc quá hạn</Tag>}{e.sameDayMax > 1 && <Tag tone="wait">{e.sameDayMax} việc cùng hạn</Tag>}</span> },
                    { key: "x", header: "Việc đang mở", mobile: "bare", cell: (e) => <Open e={e} /> },
                  ]}
                />
              </Section>
            </>
          );
        }}
      </Load>
    </>
  );
}

function Open({ e }: { e: Row }) {
  if (!e.openTasks.length) return <span className="text-muted-foreground">Không có</span>;
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" size="sm" aria-label={`Việc đang mở của ${e.fullName}`}><Eye /> {e.openTasks.length} việc</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Việc đang mở của {e.fullName}</DialogTitle></DialogHeader>
        <ul className="divide-y">
          {e.openTasks.map((t) => (
            <li key={t.id} className="py-2.5">
              <Link href={`/tasks/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link>
              <span className="flex flex-wrap items-center gap-2 text-muted-foreground">Hạn {fmtDateTime(t.dueAt)}, {fmt(t.points)} điểm <PriorityTag value={t.priority} /></span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">Mở từng việc để chuyển giao cho người khác, đổi hạn hoặc đổi ưu tiên.</p>
      </DialogContent>
    </Dialog>
  );
}

function Replan({ e, week, overloadId }: { e: Row; week: string; overloadId: string }) {
  if (!e.openTasks.length) return null;
  return (
    <FormDialog
      label="Giãn hạn"
      icon={<CalendarClock />}
      title={`Giãn hạn việc của ${e.fullName}`}
      description="Hạn cũ, hạn mới và lý do được lưu chung một quyết định. Nhân viên không bị trừ điểm vì hạn đã được gia hạn."
      fields={[
        { name: "tasks", label: "Việc được giãn hạn", type: "checks", required: true, options: e.openTasks.map((t) => ({ value: t.id, label: `${t.title} (hạn ${fmtDateTime(t.dueAt)})` })) },
        { name: "due", label: "Hạn mới", type: "datetime-local", required: true, value: `${addDays(week, 11)}T17:00` },
        { name: "reason", label: "Lý do", type: "textarea", required: true },
      ]}
      submit="Giãn hạn"
      done="Đã giãn hạn"
      onSubmit={(v) => call("POST", "/workload/replan", { overloadId, reason: str(v.reason), impacts: list(v.tasks).map((taskId) => ({ taskId, dueAt: `${str(v.due)}:00+07:00` })) })}
    />
  );
}
