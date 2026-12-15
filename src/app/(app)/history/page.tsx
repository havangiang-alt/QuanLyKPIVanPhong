"use client";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, monthOptions, Pick, Search, useFilters, weekOptions } from "@/components/app/filters";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { TaskTag } from "@/components/app/status";
import { qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime, fmtMonth, fmtRate } from "@/lib/labels";
import type { history } from "@/server/services/overview";

const KIND: Record<string, string> = { STATUS: "Chuyển trạng thái", PROGRESS: "Cập nhật tiến độ", COMMENT: "Ghi chú", DEADLINE: "Đổi hạn", SUBMIT: "Đề nghị hoàn thành", REVIEW: "Nghiệm thu", REOPEN: "Mở lại" };

export default function History() {
  const me = useMe();
  const wide = me.can.approve || me.can.manage;
  const [f, set] = useFilters({ month: "", week: "", dept: "", kind: "", q: "", page: "1" });
  const res = useApi<Res<typeof history>>(`/history${qs({ month: f.month, weekStart: f.week, departmentId: f.dept, kind: f.kind, q: f.q, page: f.page, pageSize: 30 })}`);
  return (
    <>
      <PageHeader title="Lịch sử công việc" description={wide ? undefined : "Các thay đổi trên công việc của anh/chị."} />
      <FilterBar>
        <Pick label="Kỳ ghi điểm" value={f.month} onChange={(month) => set({ month })} all="Tất cả" options={monthOptions(undefined, 18, 1)} />
        <Pick label="Tuần" value={f.week} onChange={(week) => set({ week })} all="Tất cả" options={weekOptions(20, 2)} />
        {wide && <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" />}
        <Pick label="Loại thay đổi" value={f.kind} onChange={(kind) => set({ kind })} all="Tất cả" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} />
        <Search value={f.q} onChange={(q) => set({ q })} placeholder="Tên hoặc mã công việc" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(e) => e.id}
              empty="Không có lịch sử phù hợp"
              server={{ page: d.page, total: d.total, pageSize: d.pageSize, onPage: (p) => set({ page: String(p) }) }}
              cols={[
                { key: "t", header: "Thời điểm", cell: (e) => <span className="whitespace-nowrap">{fmtDateTime(e.at)}</span> },
                { key: "w", header: "Công việc", mobile: "title", className: "min-w-52", cell: (e) => <><Link href={`${wide ? "" : "/my"}/tasks/${e.taskId}`} className="font-medium text-primary hover:underline">{e.title}</Link><span className="block text-xs font-normal text-muted-foreground">{e.jobCode} · {e.departmentName} · {fmtMonth(e.month)}</span></> },
                { key: "n", header: "Nhân viên", cell: (e) => e.fullName ?? "Cả gói việc" },
                { key: "k", header: "Thay đổi", className: "min-w-52", cell: (e) => (
                  <>
                    <span className="flex flex-wrap items-center gap-1.5">{KIND[e.kind] ?? e.kind}{e.newStatus && e.newStatus !== e.oldStatus && <TaskTag value={e.newStatus} />}{e.kind === "PROGRESS" && e.percent !== null && `${e.percent}%`}</span>
                    {typeof e.meta?.rate === "string" && <span className="block">Mức nghiệm thu {fmtRate(e.meta.rate)}</span>}
                    {typeof e.meta?.oldDue === "string" && typeof e.meta.newDue === "string" && <span className="block">{fmtDateTime(e.meta.oldDue)} → {fmtDateTime(e.meta.newDue)}</span>}
                    {e.note && <span className="block text-muted-foreground">{e.note}</span>}
                  </>
                ) },
                { key: "a", header: "Người thực hiện", cell: (e) => e.actor },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
