"use client";
import { CheckCheck, Undo2, XCircle } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, Pick, thisWeek, useFilters, weekText } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { ProposalForm } from "@/components/app/proposal-form";
import { useMe } from "@/components/app/session";
import { ProposalTag, Tag } from "@/components/app/status";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtDate, fmtNum, PROPOSAL } from "@/lib/labels";
import type { listProposals } from "@/server/services/coordination";

export default function Proposals() {
  const me = useMe();
  const manage = me.can.manage;
  const [f, set] = useFilters({ status: manage ? "SUBMITTED" : "", dept: "" });
  const res = useApi<Res<typeof listProposals>>(`/proposals${qs({ status: f.status, departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title={manage ? "Đề xuất của nhân viên" : "Đề xuất của tôi"} description="Cả 7 nhóm: ghi việc phát sinh trong ngày như nhật ký công việc. Việc chỉ được giao và tính điểm sau khi trưởng phòng duyệt.">
        {!manage && me.employeeId && <ProposalForm week={thisWeek()} />}
      </PageHeader>
      <FilterBar>
        <Pick label="Tình trạng" value={f.status} onChange={(status) => set({ status })} all="Tất cả" options={Object.entries(PROPOSAL).map(([value, label]) => ({ value, label }))} />
        {manage && <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả nhóm" />}
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              empty="Không có đề xuất"
              cols={[
                { key: "t", header: "Đề xuất", mobile: "title", className: "min-w-64", cell: (p) => <><span className="font-medium">{p.payload.title}</span><span className="block text-xs font-normal text-muted-foreground">{p.payload.jobCode}, {p.fullName} ({p.departmentName})</span></> },
                { key: "o", header: "Sản phẩm bàn giao", className: "min-w-56", cell: (p) => <>{p.payload.expectedOutput}{p.payload.note && <span className="block text-muted-foreground">{p.payload.note}</span>}</> },
                { key: "w", header: "Tuần, hạn", cell: (p) => <>{weekText(p.weekStart)}{p.payload.startTime && <span className="block text-muted-foreground">Từ {p.payload.startTime} {fmtDate(p.payload.startDate ?? p.weekStart)}</span>}<span className="block text-muted-foreground">Hạn {p.payload.dueTime ? `${p.payload.dueTime} ` : ""}{fmtDate(p.payload.dueDate)}</span>{p.payload.backfillReason && <span className="mt-1 block"><Tag tone="info">Ghi nhận bổ sung</Tag> <span className="text-xs text-muted-foreground">{p.payload.backfillReason}</span></span>}</> },
                { key: "q", header: "Hệ số", num: true, cell: (p) => <>{fmtNum(p.payload.scaleFactor)}{p.payload.scaleReason && <span className="block text-xs text-muted-foreground">{p.payload.scaleReason}</span>}</> },
                { key: "s", header: "Tình trạng", cell: (p) => <><ProposalTag value={p.status} />{p.decisionNote && <span className="mt-1 block">{p.decisionNote}</span>}{p.workPackageId && <Link href={`${manage ? "/tasks" : "/my/tasks"}/${p.workPackageId}`} className="block text-primary hover:underline">Xem công việc</Link>}</> },
                {
                  key: "x", header: "Thao tác", mobile: "bare", cell: (p) =>
                    p.status !== "SUBMITTED" ? null : manage && p.employeeId !== me.employeeId ? (
                      <div className="flex flex-wrap gap-2">
                        <FormDialog
                          label="Duyệt"
                          icon={<CheckCheck />}
                          variant="default"
                          title={`Duyệt: ${p.payload.title}`}
                          description="Việc được thêm vào kế hoạch tuần ở dạng nháp. Nếu kế hoạch tuần đã công bố, việc được giao ngay."
                          fields={[
                            { name: "scale", label: "Hệ số quy mô được duyệt", type: "select", required: true, value: p.payload.scaleFactor, options: ["1", "1.5", "2"].map((x) => ({ value: x, label: fmtNum(x) })) },
                            { name: "due", label: "Hạn hoàn thành", type: "date", required: true, value: p.payload.dueDate },
                            { name: "note", label: "Ghi chú", type: "textarea" },
                          ]}
                          submit="Duyệt đề xuất"
                          done="Đã duyệt"
                          onSubmit={(v) => call("POST", `/proposals/${p.id}/decide`, { approve: true, scaleFactor: str(v.scale), dueDate: str(v.due), note: str(v.note) })}
                        />
                        <FormDialog label="Từ chối" icon={<XCircle />} title={`Từ chối: ${p.payload.title}`} fields={[{ name: "note", label: "Lý do", type: "textarea", required: true }]} submit="Từ chối" done="Đã từ chối" onSubmit={(v) => call("POST", `/proposals/${p.id}/decide`, { approve: false, note: str(v.note) })} />
                      </div>
                    ) : p.employeeId === me.employeeId ? (
                      <FormDialog label="Rút lại" icon={<Undo2 />} title="Rút đề xuất này?" submit="Rút lại" done="Đã rút đề xuất" onSubmit={() => call("DELETE", `/proposals/${p.id}`)} />
                    ) : null,
                },
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
