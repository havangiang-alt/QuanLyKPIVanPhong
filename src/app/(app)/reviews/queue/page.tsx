"use client";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, Pick, useFilters } from "@/components/app/filters";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { Tag } from "@/components/app/status";
import { ReviewActions } from "@/components/app/task-detail";
import { qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime, fmtMonth } from "@/lib/labels";
import type { reviewQueue } from "@/server/services/execution";

export default function Queue() {
  const me = useMe();
  const [f, set] = useFilters({ dept: "", late: "", who: "" });
  const res = useApi<Res<typeof reviewQueue>>(`/reviews/queue${qs({ departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title="Chờ nghiệm thu" description="Mở từng việc để xem minh chứng và tiêu chí trước khi xác nhận." />
      <FilterBar>
        <DeptPick value={f.dept} onChange={(dept) => set({ dept, who: "" })} all="Tất cả" />
        <Pick label="Nộp" value={f.late} onChange={(late) => set({ late })} all="Tất cả" options={[{ value: "1", label: "Nộp sau hạn" }]} />
        <Pick label="Nhân viên" value={f.who} onChange={(who) => set({ who })} all="Tất cả" options={[...new Map(res.data?.items.map((i) => [i.assignment.employeeId, i.assignment.fullName]))].map(([value, label]) => ({ value, label }))} />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items.filter((r) => (!f.late || r.submittedLate) && (!f.who || r.assignment.employeeId === f.who))}
              rowKey={(r) => r.assignment.id}
              empty="Không có việc nào chờ nghiệm thu"
              cols={[
                { key: "t", header: "Công việc", mobile: "title", className: "min-w-56", cell: (r) => <><Link href={`/tasks/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link><span className="block text-xs font-normal text-muted-foreground">{r.jobCode} · {r.departmentName}</span></> },
                { key: "n", header: "Nhân viên", sort: (r) => r.assignment.fullName, cell: (r) => r.assignment.fullName },
                { key: "s", header: "Thời điểm nộp", sort: (r) => r.assignment.submittedAt, cell: (r) => <>{fmtDateTime(r.assignment.submittedAt)} {r.submittedLate && <Tag tone="bad">Sau hạn</Tag>}</> },
                { key: "m", header: "Kỳ", sort: (r) => r.performanceMonth, cell: (r) => fmtMonth(r.performanceMonth) },
                { key: "g", header: "Điểm giao", num: true, sort: (r) => Number(r.assignment.assignedPoints), cell: (r) => fmt(r.assignment.assignedPoints) },
                { key: "x", header: "Thao tác", mobile: "bare", cell: (r) => (r.assignment.employeeId === me.employeeId ? <span className="text-muted-foreground">Việc của chính anh/chị, chờ lãnh đạo nghiệm thu</span> : <div className="flex flex-wrap gap-2"><ReviewActions t={r} a={r.assignment} /></div>) },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
