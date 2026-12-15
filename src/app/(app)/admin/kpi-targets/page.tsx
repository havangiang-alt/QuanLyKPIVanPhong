"use client";
import { CheckCheck, Pencil, Settings2, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, MonthPick, useDepartments, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { ApprovalTag } from "@/components/app/status";
import { Checkbox } from "@/components/ui/checkbox";
import { vnMonth } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate, fmtMonth } from "@/lib/labels";
import type { listTargetDefaults, listTargets } from "@/server/services/policy";

type Item = Res<typeof listTargets>["items"][number];

export default function Targets() {
  const me = useMe();
  const { scoped } = useDepartments();
  const [f, set] = useFilters({ month: vnMonth(), dept: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const reason = useReasonField({ hint: "Bắt buộc khi từ chối." });
  const res = useApi<Res<typeof listTargets>>(`/kpi/targets${qs({ month: f.month, departmentId: f.dept })}`);
  const dept = f.dept || (scoped.length === 1 ? scoped[0]!.id : "");
  const pending = (res.data?.items ?? []).filter((i) => i.pending && i.id !== me.employeeId);
  const chosen = pending.filter((i) => picked.includes(i.pending!.id)).map((i) => i.pending!.id);
  return (
    <>
      <PageHeader title="Điểm KPI tối thiểu" description="Điểm do phụ trách nhập tay và lãnh đạo duyệt theo từng người, từng tháng. Hệ thống không tự đặt số điểm.">
        {dept && (
          <FormDialog
            label="Đề xuất theo mức mặc định"
            icon={<Wand2 />}
            size="default"
            title={`Đề xuất cho tháng ${fmtMonth(f.month)}`}
            description="Lập đề xuất từ mức mặc định đã được duyệt cho những người chưa có điểm. Người không có mức mặc định sẽ được bỏ qua."
            submit="Lập đề xuất"
            done={null}
            onSubmit={() => call("POST", "/kpi/targets/from-defaults", { month: f.month, departmentId: dept })}
            after={(r) => {
              const x = r as { proposed: number; missing: number };
              toast.success(`Đã lập ${x.proposed} đề xuất${x.missing ? `; ${x.missing} người chưa có mức mặc định` : ""}`);
            }}
          />
        )}
        {me.can.approve && pending.length > 0 && (
          <FormDialog
            label={chosen.length ? `Quyết định ${chosen.length} đề xuất` : "Chọn đề xuất để duyệt"}
            icon={<CheckCheck />}
            size="default"
            variant="default"
            disabled={!chosen.length}
            title={`Quyết định ${chosen.length} đề xuất điểm tối thiểu`}
            fields={[{ name: "ok", label: "Quyết định", type: "select", required: true, value: "1", options: [{ value: "1", label: "Duyệt" }, { value: "0", label: "Từ chối" }] }, reason]}
            submit="Xác nhận"
            done="Đã quyết định"
            onSubmit={(v) => call("POST", "/kpi/targets/decide-bulk", { ids: chosen, approve: str(v.ok) === "1", reason: str(v.reason) })}
            after={() => setPicked([])}
          />
        )}
      </PageHeader>
      <FilterBar>
        <MonthPick value={f.month} onChange={(month) => { set({ month }); setPicked([]); }} />
        <DeptPick value={f.dept} onChange={(d) => { set({ dept: d }); setPicked([]); }} all="Tất cả" />
      </FilterBar>
      <Load res={res}>
        {(d) => {
          const missing = d.items.filter((i) => !i.approved).length;
          return (
            <>
              {missing > 0 && <Notice tone="wait">{missing} người chưa có điểm tối thiểu được duyệt cho tháng {fmtMonth(d.month)}. KPI của những người này chưa tính được.</Notice>}
              {me.can.approve && pending.length > 1 && (
                <label className="mb-3 flex w-fit items-center gap-2">
                  <Checkbox checked={chosen.length === pending.length} onCheckedChange={(c) => setPicked(c === true ? pending.map((i) => i.pending!.id) : [])} /> Chọn tất cả {pending.length} đề xuất đang chờ
                </label>
              )}
              <Section flush>
                <DataTable
                  rows={d.items}
                  rowKey={(i) => i.id}
                  pageSize={50}
                  cols={[
                    { key: "n", header: "Nhân viên", mobile: "title", sort: (i) => i.employeeCode, cell: (i) => <><span className="font-medium">{i.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{i.employeeCode} · {i.jobTitle} · {i.departmentName}</span></> },
                    { key: "a", header: "Đang áp dụng", num: true, sort: (i) => (i.approved ? Number(i.approved.monthlyPoints) : null), cell: (i) => (i.approved ? <strong>{fmt(i.approved.monthlyPoints)}</strong> : <span className="text-muted-foreground">chưa duyệt</span>) },
                    { key: "v", header: "Duyệt bởi", cell: (i) => (i.approved ? `${i.approved.approver ?? ""}, ${fmtDate(i.approved.approvedAt)}` : "—") },
                    { key: "p", header: "Đề xuất chờ duyệt", cell: (i) => (i.pending ? (
                      <label className="flex items-start gap-2">
                        {me.can.approve && i.id !== me.employeeId && <Checkbox className="mt-0.5" aria-label={`Chọn đề xuất của ${i.fullName}`} checked={picked.includes(i.pending.id)} onCheckedChange={(c) => setPicked((s) => (c === true ? [...s, i.pending!.id] : s.filter((x) => x !== i.pending!.id)))} />}
                        <span><strong>{fmt(i.pending.monthlyPoints)}</strong>{i.pending.reason && <span className="block text-xs text-muted-foreground">{i.pending.reason}</span>}</span>
                      </label>
                    ) : "—") },
                    { key: "h", header: "Lịch sử", cell: (i) => (i.history.length > 1 ? (
                      <details>
                        <summary className="text-primary">{i.history.length} phiên bản</summary>
                        <ul className="mt-1 space-y-1">{i.history.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-1.5">{h.versionNo}: {fmt(h.monthlyPoints)} <ApprovalTag value={h.approvalState} /></li>)}</ul>
                      </details>
                    ) : "—") },
                    { key: "x", header: "Thao tác", mobile: "bare", cell: (i) => <Propose i={i} month={d.month} /> },
                  ]}
                />
              </Section>
            </>
          );
        }}
      </Load>
      {me.can.approve && <Defaults />}
    </>
  );
}

function Propose({ i, month }: { i: Item; month: string }) {
  return (
    <FormDialog
      label={i.approved ? "Đề xuất thay đổi" : "Đề xuất"}
      icon={<Pencil />}
      title={`Điểm tối thiểu tháng ${fmtMonth(month)}: ${i.fullName}`}
      description={i.suggestion ? `Mức mặc định đã duyệt (${i.suggestion.source}): ${fmt(i.suggestion.monthlyPoints)} điểm.` : "Chưa có mức mặc định cho vị trí này. Nhập số điểm do bộ phận xác định."}
      fields={[
        { name: "points", label: "Điểm tối thiểu", type: "number", required: true, value: i.pending ? String(Number(i.pending.monthlyPoints)).replace(".", ",") : "" },
        { name: "reason", label: "Căn cứ / lý do", type: "textarea", required: !!i.approved },
      ]}
      submit="Gửi đề xuất"
      done="Đã gửi lãnh đạo duyệt"
      onSubmit={(v) => call("PUT", `/kpi/targets/${i.id}/${month}`, { monthlyPoints: str(v.points), reason: str(v.reason) })}
    />
  );
}

function Defaults() {
  const { scoped } = useDepartments();
  const reason = useReasonField({ hint: "Bắt buộc khi từ chối." });
  const res = useApi<{ items: Res<typeof listTargetDefaults> }>("/kpi/target-defaults");
  return (
    <Section
      title="Mức mặc định theo bộ phận hoặc vị trí"
      description="Chỉ dùng để gợi ý khi lập đề xuất. Điểm của từng người vẫn phải được duyệt riêng."
      flush
      actions={
        <FormDialog
          label="Thêm mức mặc định"
          icon={<Settings2 />}
          title="Thêm mức mặc định"
          fields={[
            { name: "dept", label: "Bộ phận", type: "select", required: true, options: scoped.map((d) => ({ value: d.id, label: d.name })) },
            { name: "position", label: "Vị trí", hint: `Để trống: áp dụng cho cả bộ phận. Ghi đúng tên vị trí, ví dụ: ${scoped.flatMap((d) => d.positions).slice(0, 4).join(", ")}.` },
            { name: "points", label: "Điểm mỗi tháng", type: "number", required: true },
            { name: "from", label: "Áp dụng từ tháng", type: "text", required: true, placeholder: "YYYY-MM", value: vnMonth() },
            { name: "note", label: "Ghi chú", type: "textarea" },
          ]}
          done="Đã thêm, chờ duyệt"
          onSubmit={(v) => call("POST", "/kpi/target-defaults", { departmentId: str(v.dept), positionName: str(v.position), monthlyPoints: str(v.points), effectiveFromMonth: str(v.from), note: str(v.note) })}
        />
      }
    >
      <Load res={res}>
        {(d) => (
          <DataTable
            rows={d.items}
            rowKey={(x) => x.id}
            empty="Chưa có mức mặc định"
            cols={[
              { key: "d", header: "Áp dụng cho", mobile: "title", cell: (x) => `${x.departmentName}${x.positionName ? ` – ${x.positionName}` : " (cả bộ phận)"}` },
              { key: "p", header: "Điểm mỗi tháng", num: true, cell: (x) => fmt(x.monthlyPoints) },
              { key: "f", header: "Từ tháng", cell: (x) => fmtMonth(x.effectiveFromMonth) },
              { key: "s", header: "Tình trạng", cell: (x) => <ApprovalTag value={x.approvalState} /> },
              { key: "n", header: "Ghi chú", cell: (x) => x.note },
              { key: "x", header: "Thao tác", mobile: "bare", cell: (x) => (["DRAFT", "PROPOSED"].includes(x.approvalState) ? <FormDialog label="Quyết định" title="Quyết định mức mặc định" fields={[{ name: "ok", label: "Quyết định", type: "select", required: true, options: [{ value: "1", label: "Duyệt" }, { value: "0", label: "Từ chối" }] }, reason]} submit="Xác nhận" done="Đã quyết định" onSubmit={(v) => call("POST", `/kpi/target-defaults/${x.id}/decide`, { approve: str(v.ok) === "1", reason: str(v.reason) })} /> : null) },
            ]}
          />
        )}
      </Load>
    </Section>
  );
}
