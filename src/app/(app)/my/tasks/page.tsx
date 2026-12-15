"use client";
import Link from "next/link";
import { NoTasks } from "@/components/app/task-detail";
import { TaskFilterBar, useTaskFilters } from "@/components/app/task-filters";
import { Empty, Load, PageHeader, Pager } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { OverdueTag, PriorityTag, TaskTag } from "@/components/app/status";
import { type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime, fmtRate } from "@/lib/labels";
import type { listMyTasks } from "@/server/services/tasks";

export default function MyTasks() {
  const me = useMe();
  const { f, set, query } = useTaskFilters();
  const res = useApi<Res<typeof listMyTasks>>(me.employeeId ? `/me/tasks${query}` : null);
  if (!me.employeeId) return <Empty title="Tài khoản này không gắn hồ sơ nhân viên" />;
  return (
    <>
      <PageHeader title="Việc của tôi" />
      <TaskFilterBar f={f} set={set} />
      <Load res={res}>
        {(d) =>
          d.items.length ? (
            <>
              <ul className="grid gap-3 lg:grid-cols-2">
                {d.items.map((t) => {
                  const a = t.assignments[0]!;
                  const done = a.status === "DA_NGHIEM_THU";
                  return (
                    <li key={t.id}>
                      <Link href={`/my/tasks/${t.id}`} className="block h-full rounded-lg border bg-card p-4 hover:border-ring">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TaskTag value={a.status} />
                          {t.isOverdue && <OverdueTag />}
                          <PriorityTag value={t.priority} />
                        </div>
                        <h2 className="mt-2 font-semibold">{t.title}</h2>
                        <p className="text-muted-foreground">{t.jobCode}{t.scopeKey ? ` · ${t.scopeKey}` : ""}</p>
                        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                          <div><dt className="text-xs text-muted-foreground">Hạn</dt><dd>{fmtDateTime(t.dueAt)}</dd></div>
                          <div><dt className="text-xs text-muted-foreground">{done ? "Điểm đạt" : "Điểm dự kiến"}</dt><dd className="font-semibold">{done ? `${fmt(a.awardedPoints)} (${fmtRate(a.rate)})` : fmt(a.assignedPoints)}</dd></div>
                          <div><dt className="text-xs text-muted-foreground">Tiến độ</dt><dd>{a.percent}%</dd></div>
                        </dl>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: String(p) })} />
            </>
          ) : <NoTasks />
        }
      </Load>
    </>
  );
}
