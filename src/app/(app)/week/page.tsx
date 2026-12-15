"use client";
import { Flame, Plus } from "lucide-react";
import Link from "next/link";
import { DeptPick, FilterBar, thisWeek, useFilters, WeekPick } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { ProposalForm } from "@/components/app/proposal-form";
import { useMe } from "@/components/app/session";
import { OverdueTag, PriorityTag, TaskTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime } from "@/lib/labels";
import type { weekBoard } from "@/server/services/coordination";

type Board = Res<typeof weekBoard>;
type Task = Board["planned"][number];

export default function Week() {
  const me = useMe();
  const manage = me.can.manage;
  const [f, set] = useFilters({ week: thisWeek(), dept: "" });
  const res = useApi<Board>(`/week${qs({ weekStart: f.week, departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title="Công việc tuần" description={manage ? "Toàn bộ việc đã giao của các nhóm anh/chị phụ trách." : "Việc của anh/chị trong tuần đã chọn."}>
        {!manage && me.planningMode === "PROPOSAL" && <ProposalForm week={f.week} />}
        {!manage && me.employeeId && (
          <FormDialog
            label="Báo quá tải"
            icon={<Flame />}
            size="default"
            title="Báo quá tải trong tuần"
            description="Trưởng phòng sẽ xem danh sách việc của anh/chị và quyết định giãn hạn hoặc chuyển bớt việc."
            fields={[{ name: "reason", label: "Nêu rõ việc nào trùng hạn hoặc không kịp", type: "textarea", rows: 4, required: true }]}
            submit="Gửi trưởng phòng"
            done="Đã gửi trưởng phòng"
            onSubmit={(v) => call("POST", "/overload-requests", { weekStart: f.week, reason: str(v.reason) })}
          />
        )}
        {me.can.manage && <Button asChild><Link href={`/tasks/new${qs({ week: f.week, dept: f.dept })}`}><Plus /> Giao việc</Link></Button>}
      </PageHeader>
      <FilterBar>
        <WeekPick value={f.week} onChange={(week) => set({ week })} />
        {manage && <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả nhóm" />}
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <>
            <Zone title="A. Chuyển tiếp từ tuần trước" hint="Việc giao ở tuần trước chưa kết thúc. Điểm chỉ tính một lần cho cả quá trình." rows={d.carryover} empty="Không có việc chuyển tiếp" manage={manage} />
            <Zone title="B. Theo kế hoạch" rows={d.planned} empty="Chưa có việc theo kế hoạch trong tuần này" manage={manage} />
            <Zone title="C. Phát sinh" rows={d.adHoc} empty="Không có việc phát sinh" manage={manage} />
          </>
        )}
      </Load>
    </>
  );
}

function Zone({ title, hint, rows, empty, manage }: { title: string; hint?: string; rows: Task[]; empty: string; manage: boolean }) {
  return (
    <Section title={`${title} (${rows.length})`} description={hint} flush>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((t) => (
            <li key={t.id}>
              <Link href={`${manage ? "/tasks" : "/my/tasks"}/${t.id}`} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-accent/50 md:flex-row md:items-center md:gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t.title}</span>
                  <span className="block text-muted-foreground">
                    {t.jobCode}{manage ? `, ${t.departmentName}: ${t.assignments.map((a) => a.fullName).join(", ")}` : t.scopeKey ? `, ${t.scopeKey}` : ""}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <TaskTag value={manage ? t.status : t.assignments[0]!.status} />
                  {t.isOverdue && <OverdueTag />}
                  <PriorityTag value={t.priority} />
                </span>
                <span className="shrink-0 text-muted-foreground md:w-72 md:text-right">Hạn {fmtDateTime(t.dueAt)}, {fmt(manage ? t.totalPoints : t.assignments[0]!.assignedPoints)} điểm</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-5 text-muted-foreground">{empty}</p>}
    </Section>
  );
}
