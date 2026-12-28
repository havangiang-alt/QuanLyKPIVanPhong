"use client";
import { CalendarPlus, Pencil, Plus, SendHorizonal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/app/data-table";
import { DeletePlan } from "@/components/app/delete-plan";
import { DeptPick, FilterBar, MonthPick, Pick, thisWeek, useDepartments, useFilters, WeekPick, weekOptions } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { vnMonth } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate } from "@/lib/labels";
import type { listPlans } from "@/server/services/tasks";

export default function Plans() {
  const router = useRouter();
  const { scoped } = useDepartments();
  // Mặc định chỉ xem tuần hiện tại; chọn tuần cũ ở ô Tuần, hoặc chuyển sang xem cả tháng.
  const [f, set] = useFilters({ view: "week", week: thisWeek(), month: vnMonth(), dept: "" });
  const byWeek = f.view !== "month";
  const res = useApi<Res<typeof listPlans>>(`/work-plans${qs({ weekStart: byWeek ? f.week : "", month: byWeek ? "" : f.month, departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title="Kế hoạch tuần" description="Lập nháp, kiểm tra rồi công bố để giao việc cho nhân viên.">
        <FormDialog
          label="Lập tuần mới"
          icon={<CalendarPlus />}
          size="default"
          title="Lập kế hoạch tuần"
          fields={[
            { name: "dept", label: "Bộ phận", type: "select", required: true, value: f.dept || (scoped.length === 1 ? scoped[0]!.id : ""), options: scoped.map((d) => ({ value: d.id, label: d.name })) },
            { name: "week", label: "Tuần", type: "select", required: true, value: thisWeek(), options: weekOptions(2, 6) },
            { name: "note", label: "Ghi chú", type: "textarea" },
          ]}
          submit="Tạo kế hoạch"
          done="Đã tạo kế hoạch nháp"
          onSubmit={(v) => call("POST", "/work-plans", { departmentId: str(v.dept), weekStart: str(v.week), note: str(v.note) })}
          after={(r) => router.push(`/work-plans/${(r as { id: string }).id}`)}
        />
        <Button asChild><Link href={`/tasks/new${qs({ dept: f.dept })}`}><Plus /> Giao việc</Link></Button>
      </PageHeader>
      <FilterBar>
        <Pick label="Xem theo" value={byWeek ? "week" : "month"} onChange={(view) => set({ view })} options={[{ value: "week", label: "Tuần" }, { value: "month", label: "Tháng" }]} />
        {byWeek ? <WeekPick value={f.week} onChange={(week) => set({ week })} /> : <MonthPick value={f.month} onChange={(month) => set({ month })} />}
        <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              empty={byWeek ? "Chưa có kế hoạch trong tuần này" : "Chưa có kế hoạch trong tháng này"}
              emptyHint={byWeek ? "Chọn tuần khác ở ô Tuần, hoặc chọn Lập tuần mới để bắt đầu." : "Chọn Lập tuần mới để bắt đầu."}
              cols={[
                { key: "w", header: "Tuần", mobile: "title", sort: (p) => p.weekStart, cell: (p) => <><Link href={`/work-plans/${p.id}`} className="font-medium text-primary hover:underline">{p.weekLabel}</Link><span className="block text-xs font-normal text-muted-foreground">{fmtDate(p.weekStart)} – {fmtDate(p.weekEnd)}</span></> },
                { key: "d", header: "Bộ phận", sort: (p) => p.departmentName, cell: (p) => p.departmentName },
                { key: "s", header: "Tình trạng", sort: (p) => p.status, cell: (p) => (p.status === "PUBLISHED" ? <Tag tone="good" icon={SendHorizonal}>Đã công bố {fmtDate(p.publishedAt)}</Tag> : <Tag tone="wait" icon={Pencil}>Nháp</Tag>) },
                { key: "n", header: "Số việc", num: true, sort: (p) => p.taskCount, cell: (p) => p.taskCount },
                { key: "a", header: "Đã nghiệm thu", num: true, cell: (p) => `${p.acceptedCount}/${p.taskCount}` },
                { key: "p", header: "Tổng điểm", num: true, sort: (p) => Number(p.totalPoints), cell: (p) => fmt(p.totalPoints) },
                {
                  key: "x", header: "Thao tác", mobile: "bare", cell: (p) =>
                    p.status === "DRAFT" && p.taskCount === 0 && scoped.some((d) => d.id === p.departmentId) ? <DeletePlan id={p.id} label={`${p.weekLabel} – ${p.departmentName}`} /> : null,
                },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
