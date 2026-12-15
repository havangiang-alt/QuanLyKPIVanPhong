"use client";
import { FilePlus2, NotebookPen, SendHorizonal } from "lucide-react";
import Link from "next/link";
import { DeptPick, FilterBar, MonthPick, useDepartments, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Blockers, ExportButtons, Forecast, MonthTable, PolicyNote } from "@/components/app/month-sheet";
import { Empty, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { ReportTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { vnMonth } from "@/domain/time";
import { act, call, qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime, fmtMonth } from "@/lib/labels";
import type { previewMonth } from "@/server/services/monthly";

export default function DepartmentMonth() {
  const { scoped, ready } = useDepartments();
  const [f, set] = useFilters({ month: vnMonth(), dept: "" });
  const dept = f.dept || scoped[0]?.id || "";
  const res = useApi<Res<typeof previewMonth>>(dept ? `/monthly/previews${qs({ departmentId: dept, month: f.month })}` : null);
  if (ready && !dept) return <Empty title="Chưa được phân công phụ trách bộ phận nào" />;
  return (
    <>
      <PageHeader title="Bảng KPI nhóm" description="Số liệu tự tổng hợp từ các việc đã nghiệm thu. Kết quả chỉ chính thức sau khi lãnh đạo phê duyệt và khóa." />
      <FilterBar>
        <MonthPick value={f.month} onChange={(month) => set({ month })} />
        <DeptPick value={dept} onChange={(d) => set({ dept: d })} />
      </FilterBar>
      <Load res={res}>
        {(d) => {
          const r = d.report;
          const status = r?.status ?? "NONE";
          const editable = status === "DRAFT" || status === "RETURNED";
          const locked = status === "LOCKED";
          return (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ReportTag value={status} />
                  {r && <Link href={`/monthly/reports/${r.id}`} className="text-primary hover:underline">{r.reportCode}</Link>}
                  {r?.submittedAt && status === "SUBMITTED" && <span className="text-muted-foreground">{r.submittedBy} trình lúc {fmtDateTime(r.submittedAt)}</span>}
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                  {!r && <Button size="sm" onClick={() => act(() => call("POST", "/monthly/reports", { departmentId: dept, month: f.month }), "Đã lập bảng KPI tháng")}><FilePlus2 /> Lập bảng KPI tháng</Button>}
                  {r && editable && (
                    <>
                      <FormDialog
                        label="Nhận xét"
                        icon={<NotebookPen />}
                        wide
                        title="Nhận xét trong bảng KPI"
                        fields={[
                          { name: "manager", label: "Nhận xét chung của bộ phận", type: "textarea", value: r.managerNote ?? "" },
                          ...d.rows.map((x) => ({ name: x.employeeId, label: x.fullName, value: r.employeeNotes[x.employeeId] ?? "" })),
                        ]}
                        onSubmit={(v) => call("PATCH", `/monthly/reports/${r.id}`, { managerNote: str(v.manager), employeeNotes: Object.fromEntries(d.rows.map((x) => [x.employeeId, str(v[x.employeeId]).trim()]).filter(([, n]) => n)) })}
                      />
                      <FormDialog
                        label="Trình phê duyệt"
                        icon={<SendHorizonal />}
                        variant="default"
                        title={`Trình KPI tháng ${fmtMonth(f.month)}`}
                        description="Sau khi trình, phụ trách không thay đổi được dữ liệu của tháng cho tới khi lãnh đạo duyệt hoặc trả lại."
                        submit="Trình phê duyệt"
                        done="Đã trình lãnh đạo"
                        onSubmit={() => call("POST", `/monthly/reports/${r.id}/submit`)}
                      >
                        {() => <Blockers items={d.blockers} title="Lãnh đạo chưa thể khóa" />}
                      </FormDialog>
                    </>
                  )}
                  <ExportButtons id={r?.id ?? null} locked={locked} />
                </div>
              </div>
              {status === "RETURNED" && <Notice tone="bad" title={`${r!.returnedBy} trả lại lúc ${fmtDateTime(r!.returnedAt)}`}>{r!.returnReason}</Notice>}
              {r?.revisionReason && !locked && <Notice title="Bản hiệu chỉnh">Lý do mở: {r.revisionReason}. Bản đã khóa trước đó vẫn là bản hiện hành cho tới khi bản này được khóa.</Notice>}
              {!locked && <Blockers items={d.blockers} />}
              {!locked && d.warnings.length > 0 && <Notice tone="wait" title="Cần lưu ý, không chặn khóa"><ul className="mt-1 list-disc space-y-0.5 pl-4">{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
              <Section title={`Tháng ${fmtMonth(d.month)} – ${d.departmentName}`} flush>
                <MonthTable sheet={d} official={locked} notes={r?.employeeNotes} />
              </Section>
              {r?.managerNote && <Section title="Nhận xét của bộ phận"><p className="whitespace-pre-line">{r.managerNote}</p></Section>}
              {!locked && <Forecast rows={d.forecast} names={new Map(d.rows.map((x) => [x.employeeId, x.fullName]))} />}
              <PolicyNote sheet={d} />
            </>
          );
        }}
      </Load>
    </>
  );
}
