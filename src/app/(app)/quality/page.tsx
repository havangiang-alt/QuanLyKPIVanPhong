"use client";
import { CheckCheck, CircleX, ClipboardPlus, RotateCcw, TriangleAlert, Wrench } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import { useDepartments, useFilters, FilterBar, Pick } from "@/components/app/filters";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { FindingTag, SeverityTag, Tag } from "@/components/app/status";
import { vnDate } from "@/domain/time";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDate, SEVERITY } from "@/lib/labels";
import type { listEmployees } from "@/server/services/org";
import type { listQuality } from "@/server/services/quality";

type Data = Res<typeof listQuality>;
const severities = Object.entries(SEVERITY).map(([value, label]) => ({ value, label }));

export default function Quality() {
  const me = useMe();
  const plan = me.can.manage && !me.can.approve;
  const { scoped } = useDepartments();
  const [f, set] = useFilters({ dept: "" });
  const res = useApi<Data>("/quality");
  const staff = useApi<Res<typeof listEmployees>>(me.can.manage ? "/employees?status=ACTIVE" : null);
  const people = staff.data?.items ?? [];
  const groupOf = (id: string) => people.filter((e) => !id || e.departmentId === id).map((e) => ({ value: e.id, label: `${e.fullName} (${e.departmentName})` }));
  return (
    <>
      <PageHeader title="Kiểm tra chất lượng" description="Ghi nhận lỗi và khắc phục. Người kiểm tra không sửa được điểm KPI; lỗi ghi trên việc sẽ dừng tự nghiệm thu của việc đó.">
        {plan && (
          <>
            <FormDialog
              label="Lập lượt kiểm tra"
              icon={<ClipboardPlus />}
              variant="default"
              size="default"
              wide
              title="Lập lượt kiểm tra"
              fields={[
                { name: "dept", label: "Nhóm được kiểm tra", type: "select", required: true, options: scoped.map((d) => ({ value: d.id, label: d.name })) },
                { name: "date", label: "Ngày kiểm tra", type: "date", required: true, value: vnDate() },
                { name: "area", label: "Khu vực, nội dung", required: true, wide: true },
                { name: "who", label: "Người được ủy quyền kiểm tra", type: "select", required: true, wide: true, options: groupOf("") },
                { name: "items", label: "Các mục kiểm tra (mỗi dòng một mục)", type: "textarea", rows: 5, required: true },
              ]}
              submit="Giao kiểm tra"
              done="Đã giao lượt kiểm tra"
              onSubmit={(v) => call("POST", "/quality/inspections", { departmentId: str(v.dept), plannedDate: str(v.date), area: str(v.area), inspectorId: str(v.who), checklist: str(v.items).split("\n").map((x) => x.trim()).filter(Boolean) })}
            />
            <FormDialog
              label="Ghi nhận lỗi"
              icon={<TriangleAlert />}
              size="default"
              title="Ghi nhận lỗi cần khắc phục"
              fields={[
                { name: "who", label: "Người khắc phục", type: "select", required: true, options: groupOf("") },
                { name: "severity", label: "Mức độ", type: "select", required: true, options: severities },
                { name: "text", label: "Nội dung", type: "textarea", required: true },
                { name: "due", label: "Hạn khắc phục", type: "date" },
              ]}
              submit="Ghi nhận"
              done="Đã ghi nhận"
              onSubmit={(v) => call("POST", "/quality/findings", { departmentId: people.find((e) => e.id === str(v.who))?.departmentId, responsibleId: str(v.who), severity: str(v.severity), description: str(v.text), dueDate: str(v.due) || null })}
            />
          </>
        )}
      </PageHeader>
      {me.can.manage && <FilterBar><Pick label="Nhóm" value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" options={scoped.map((d) => ({ value: d.id, label: d.name }))} /></FilterBar>}
      <Load res={res}>
        {(d) => (
          <>
            <Section title="Lượt kiểm tra" flush>
              <DataTable
                rows={d.inspections.filter((i) => !f.dept || i.departmentId === f.dept)}
                rowKey={(i) => i.id}
                empty="Không có lượt kiểm tra"
                cols={[
                  { key: "a", header: "Nội dung", mobile: "title", cell: (i) => <><span className="font-medium">{i.area}</span><span className="block text-xs font-normal text-muted-foreground">{i.departmentName}</span></> },
                  { key: "d", header: "Ngày", sort: (i) => i.plannedDate, cell: (i) => fmtDate(i.plannedDate) },
                  { key: "w", header: "Người kiểm tra", cell: (i) => i.inspectorName },
                  { key: "r", header: "Kết quả", cell: (i) => (i.status === "PLANNED" ? <Tag tone="wait">Chưa thực hiện</Tag> : i.status === "CANCELLED" ? <Tag>Đã hủy</Tag> : <>{i.results!.filter((r) => r.passed).length}/{i.results!.length} mục đạt{i.results!.some((r) => !r.passed) && <span className="block text-muted-foreground">Chưa đạt: {i.results!.filter((r) => !r.passed).map((r) => r.text).join("; ")}</span>}</>) },
                  { key: "x", header: "Thao tác", mobile: "bare", cell: (i) => (
                    <div className="flex flex-wrap gap-2 empty:hidden">
                      {i.isMine && i.status === "PLANNED" && (
                        <FormDialog
                          label="Ghi kết quả"
                          icon={<CheckCheck />}
                          variant="default"
                          title={`Kết quả kiểm tra: ${i.area}`}
                          fields={[
                            { name: "ok", label: "Các mục đạt", type: "checks", options: i.checklist.map((t) => ({ value: t, label: t })) },
                            { name: "severity", label: "Mức độ lỗi", type: "select", required: true, options: severities, when: (v) => i.checklist.some((t) => !list(v.ok).includes(t)) },
                            { name: "text", label: "Mô tả lỗi cần khắc phục", type: "textarea", required: true, when: (v) => i.checklist.some((t) => !list(v.ok).includes(t)) },
                            { name: "note", label: "Ghi chú chung", type: "textarea", rows: 2 },
                          ]}
                          submit="Lưu kết quả"
                          done="Đã lưu kết quả kiểm tra"
                          onSubmit={(v) => {
                            const bad = i.checklist.some((t) => !list(v.ok).includes(t));
                            return call("POST", `/quality/inspections/${i.id}/complete`, { results: i.checklist.map((text) => ({ text, passed: list(v.ok).includes(text) })), note: str(v.note), findings: bad ? [{ description: str(v.text), severity: str(v.severity) }] : [] });
                          }}
                        />
                      )}
                      {i.canManage && !me.can.approve && i.status === "PLANNED" && <FormDialog label="Hủy lượt" icon={<CircleX />} title="Hủy lượt kiểm tra?" fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Hủy lượt" danger done="Đã hủy" onSubmit={(v) => call("POST", `/quality/inspections/${i.id}/cancel`, { reason: str(v.reason) })} />}
                    </div>
                  ) },
                ]}
              />
            </Section>
            <Section title="Lỗi và khắc phục" flush>
              <DataTable
                rows={d.findings.filter((x) => !f.dept || x.departmentId === f.dept)}
                rowKey={(x) => x.id}
                empty="Không có lỗi nào được ghi nhận"
                cols={[
                  { key: "t", header: "Nội dung", mobile: "title", className: "min-w-64", cell: (x) => <><span className="font-medium">{x.description}</span><span className="block text-xs font-normal text-muted-foreground">{x.departmentName}{x.taskTitle ? `, việc: ${x.taskTitle}` : ""}, {x.reportedByName} ghi nhận {fmtDate(x.createdAt)}</span></> },
                  { key: "s", header: "Mức độ", cell: (x) => <SeverityTag value={x.severity} /> },
                  { key: "w", header: "Người khắc phục", cell: (x) => <>{x.responsibleName ?? "Chưa giao"}{x.dueDate && <span className="block text-xs text-muted-foreground">Hạn {fmtDate(x.dueDate)}</span>}</> },
                  { key: "r", header: "Tình trạng", className: "min-w-44", cell: (x) => <><FindingTag value={x.status} />{x.remediation && <span className="mt-1 block">{x.remediation}</span>}{x.rootCause && <span className="block text-muted-foreground">Nguyên nhân: {x.rootCause}</span>}{x.closingNote && <span className="block text-muted-foreground">{x.closingNote}</span>}</> },
                  { key: "x", header: "Thao tác", mobile: "bare", cell: (x) => (
                    <div className="flex flex-wrap gap-2 empty:hidden">
                      {(x.isMine || x.canManage) && x.status === "OPEN" && <FormDialog label="Báo đã khắc phục" icon={<Wrench />} variant={x.isMine ? "default" : "outline"} title="Báo đã khắc phục" fields={[{ name: "note", label: "Đã làm gì", type: "textarea", required: true }, { name: "cause", label: "Nguyên nhân", type: "textarea", rows: 2 }]} submit="Gửi xác nhận" done="Đã gửi trưởng phòng xác nhận" onSubmit={(v) => call("POST", `/quality/findings/${x.id}/act`, { action: "REMEDIATE", note: str(v.note), rootCause: str(v.cause) })} />}
                      {x.canManage && x.status === "REMEDIATED" && (
                        <>
                          <FormDialog label="Xác nhận đạt" icon={<CheckCheck />} variant="default" title="Xác nhận đã khắc phục" fields={[{ name: "note", label: "Kết quả kiểm tra lại", type: "textarea", required: true }]} submit="Xác nhận" done="Đã xác nhận" onSubmit={(v) => call("POST", `/quality/findings/${x.id}/act`, { action: "CLOSE", note: str(v.note) })} />
                          <FormDialog label="Yêu cầu làm lại" icon={<RotateCcw />} title="Yêu cầu khắc phục lại" fields={[{ name: "note", label: "Điểm chưa đạt", type: "textarea", required: true }]} submit="Gửi lại" done="Đã yêu cầu làm lại" onSubmit={(v) => call("POST", `/quality/findings/${x.id}/act`, { action: "REOPEN", note: str(v.note) })} />
                        </>
                      )}
                      {x.canManage && x.status === "OPEN" && <FormDialog label="Không phải lỗi" icon={<CircleX />} title="Đóng vì không phải lỗi" fields={[{ name: "note", label: "Căn cứ", type: "textarea", required: true }]} submit="Đóng" done="Đã đóng" onSubmit={(v) => call("POST", `/quality/findings/${x.id}/act`, { action: "DISMISS", note: str(v.note) })} />}
                    </div>
                  ) },
                ]}
              />
            </Section>
          </>
        )}
      </Load>
    </>
  );
}
