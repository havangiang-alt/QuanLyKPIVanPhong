"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { Load, PageHeader, Section } from "@/components/app/page";
import { OverdueTag, Tag, TaskTag } from "@/components/app/status";
import { TaskFilterBar, useTaskFilters } from "@/components/app/task-filters";
import { Button } from "@/components/ui/button";
import { type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime } from "@/lib/labels";
import type { listTasks } from "@/server/services/tasks";

export default function Tasks() {
  const { f, set, query } = useTaskFilters();
  const res = useApi<Res<typeof listTasks>>(`/tasks${query}`);
  return (
    <>
      <PageHeader title="Danh sách công việc">
        <Button asChild><Link href="/tasks/new"><Plus /> Giao việc</Link></Button>
      </PageHeader>
      <TaskFilterBar f={f} set={set} dept />
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(t) => t.id}
              empty="Không có công việc phù hợp"
              emptyHint="Thử đổi tháng hoặc bỏ bớt bộ lọc."
              server={{ page: d.page, total: d.total, pageSize: d.pageSize, onPage: (p) => set({ page: String(p) }) }}
              cols={[
                { key: "t", header: "Công việc", mobile: "title", className: "min-w-56", cell: (t) => <><Link href={`/tasks/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link><span className="block text-xs font-normal text-muted-foreground">{t.jobCode} · {t.departmentName}{t.scopeKey ? ` · ${t.scopeKey}` : ""}</span></> },
                { key: "a", header: "Người thực hiện", cell: (t) => t.assignments.map((a) => a.fullName).join(", ") },
                { key: "d", header: "Hạn", cell: (t) => <span className="whitespace-nowrap">{fmtDateTime(t.dueAt)}</span> },
                { key: "g", header: "Điểm giao", num: true, cell: (t) => fmt(t.totalPoints) },
                { key: "w", header: "Điểm đạt", num: true, cell: (t) => (t.assignments.some((a) => a.awardedPoints !== null) ? fmt(t.assignments.reduce((s, a) => s + Number(a.awardedPoints ?? 0), 0)) : "—") },
                { key: "s", header: "Trạng thái", cell: (t) => <span className="flex flex-wrap gap-1">{t.publishState === "DRAFT" ? <Tag tone="wait">Nháp</Tag> : <TaskTag value={t.status} />}{t.isOverdue && <OverdueTag />}</span> },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
