"use client";
import { Gavel, Plus } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import { useDepartments } from "@/components/app/filters";
import { FormDialog, str, type Values } from "@/components/app/form-dialog";
import { Empty, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { ApprovalTag, GradeTag } from "@/components/app/status";
import { vnMonth } from "@/domain/time";
import { call, type Res, useApi } from "@/lib/client";
import { CALC_MODE, fmtDate, fmtMonth, fmtNum, fmtRate } from "@/lib/labels";
import type { listGradePolicies, listPolicies } from "@/server/services/policy";

type Policy = Res<typeof listPolicies>[number];
const text = (xs: string[]) => xs.map((x) => String(Number(x)).replace(".", ",")).join("; ");
const val = (v: Values, k: string) => Number(str(v[k]).replace(",", "."));

export default function KpiSettings() {
  const me = useMe();
  const res = useApi<{ items: Policy[] }>("/kpi/policies");
  return (
    <Load res={res}>
      {(d) => {
        const b = d.items.find((p) => p.calcMode === "KPI7");
        return (
          <>
            <PageHeader title="Cấu hình KPI" description="Mỗi thay đổi tạo một phiên bản mới và chỉ áp dụng từ tháng hiệu lực sau khi được duyệt. Tháng đã khóa không bị ảnh hưởng.">
              {(me.can.approve || me.can.head) && (
                <FormDialog
                  label="Đề xuất phiên bản mới"
                  icon={<Plus />}
                  variant="default"
                  size="default"
                  wide
                  title="Đề xuất chính sách KPI mới"
                  fields={[
                    { name: "name", label: "Tên chính sách", required: true, wide: true, value: b?.name ?? "" },
                    { name: "from", label: "Hiệu lực từ tháng", required: true, placeholder: "YYYY-MM", value: vnMonth() },
                    { name: "a", label: "Ngưỡng loại A (từ)", type: "number", required: true, value: b ? text([b.aMin]) : "" },
                    { name: "b", label: "Ngưỡng loại B (từ)", type: "number", required: true, value: b ? text([b.bMin]) : "" },
                    { name: "bonus", label: "Điểm cộng tối đa mỗi tháng", type: "number", required: true, hint: "Để 0 nếu không áp dụng điểm cộng.", value: b ? text([b.bonusCap]) : "" },
                    { name: "penalty", label: "Điểm trừ tối đa mỗi tháng", type: "number", required: true, hint: "Để 0 nếu không áp dụng điểm trừ.", value: b ? text([b.penaltyCap]) : "" },
                    { name: "note", label: "Căn cứ thay đổi", type: "textarea", required: true },
                  ]}
                  submit="Gửi phê duyệt"
                  done="Đã gửi phê duyệt"
                  onSubmit={(v) => call("POST", "/kpi/policies", { name: str(v.name), effectiveFromMonth: str(v.from), aMin: str(v.a), bMin: str(v.b), bonusCap: str(v.bonus), penaltyCap: str(v.penalty), note: str(v.note) })}
                >
                  {(v) => {
                    const [a, bm] = [val(v, "a"), val(v, "b")];
                    if (!(a > bm && bm > 0)) return <Notice tone="bad" className="mb-0">Ngưỡng A phải lớn hơn ngưỡng B và ngưỡng B phải lớn hơn 0.</Notice>;
                    return (
                      <div className="rounded-md bg-muted px-3 py-2.5">
                        <p>A: từ {fmtNum(a)} trở lên. B: từ {fmtNum(bm)} đến dưới {fmtNum(a)}. C: dưới {fmtNum(bm)}.</p>
                        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{[bm - 0.01, bm, a - 0.01, a, 105].map((s) => <span key={s} className="inline-flex items-center gap-1.5">{fmtNum(s)} <GradeTag grade={s >= a ? "A" : s >= bm ? "B" : "C"} /></span>)}</p>
                      </div>
                    );
                  }}
                </FormDialog>
              )}
            </PageHeader>
            {!d.items.some((p) => p.approvalState === "APPROVED") && <Notice tone="wait" title="Chưa có chính sách KPI được phê duyệt">Chỉ lập được kế hoạch nháp, chưa công bố giao việc và chưa khóa được KPI tháng.</Notice>}
            <GroupGrades />
            {d.items.length ? d.items.map((p) => <PolicyCard key={p.id} p={p} />) : <Empty title="Chưa có chính sách KPI" />}
          </>
        );
      }}
    </Load>
  );
}

/** Ngưỡng xếp loại riêng của từng nhóm; nhóm không có ngưỡng riêng dùng ngưỡng của chính sách. */
function GroupGrades() {
  const me = useMe();
  const { scoped } = useDepartments();
  const res = useApi<{ items: Res<typeof listGradePolicies> }>("/kpi/grade-policies");
  const items = res.data?.items ?? [];
  if (!items.length && !me.can.head && !me.can.approve) return null;
  return (
    <Section
      flush
      title="Ngưỡng A/B/C riêng theo nhóm"
      description="Nhóm không có ngưỡng riêng được duyệt thì dùng ngưỡng của chính sách KPI."
      actions={
        <FormDialog
          label="Đề xuất ngưỡng riêng"
          icon={<Plus />}
          title="Đề xuất ngưỡng xếp loại cho một nhóm"
          fields={[
            { name: "dept", label: "Nhóm", type: "select", required: true, options: scoped.map((d) => ({ value: d.id, label: d.name })) },
            { name: "from", label: "Hiệu lực từ tháng", required: true, placeholder: "YYYY-MM", value: vnMonth() },
            { name: "a", label: "Ngưỡng loại A (từ %)", type: "number", required: true },
            { name: "b", label: "Ngưỡng loại B (từ %)", type: "number", required: true },
            { name: "note", label: "Căn cứ", type: "textarea", required: true },
          ]}
          submit="Gửi phê duyệt"
          done="Đã gửi phê duyệt"
          onSubmit={(v) => call("POST", "/kpi/grade-policies", { departmentId: str(v.dept), effectiveFromMonth: str(v.from), aMin: str(v.a), bMin: str(v.b), note: str(v.note) })}
        />
      }
    >
      <DataTable
        rows={items}
        rowKey={(g) => g.id}
        empty="Chưa có ngưỡng riêng"
        cols={[
          { key: "d", header: "Nhóm", mobile: "title", cell: (g) => `${g.departmentName}, phiên bản ${g.versionNo}` },
          { key: "m", header: "Hiệu lực từ", cell: (g) => fmtMonth(g.effectiveFromMonth) },
          { key: "a", header: "Loại A từ", num: true, cell: (g) => `${fmtNum(g.aMin)}%` },
          { key: "b", header: "Loại B từ", num: true, cell: (g) => `${fmtNum(g.bMin)}%` },
          { key: "s", header: "Tình trạng", cell: (g) => <ApprovalTag value={g.approvalState} /> },
          { key: "x", header: "Thao tác", mobile: "bare", cell: (g) => (me.can.approve && g.approvalState === "PROPOSED" ? <FormDialog label="Quyết định" icon={<Gavel />} title={`Ngưỡng xếp loại nhóm ${g.departmentName}`} description={g.note} fields={[{ name: "ok", label: "Quyết định", type: "select", required: true, options: [{ value: "1", label: "Phê duyệt" }, { value: "0", label: "Từ chối" }] }, { name: "reason", label: "Lý do / ghi chú", type: "textarea" }]} submit="Xác nhận" done="Đã quyết định" onSubmit={(v) => call("POST", `/kpi/grade-policies/${g.id}/decide`, { approve: str(v.ok) === "1", reason: str(v.reason) })} /> : null) },
        ]}
      />
    </Section>
  );
}

function PolicyCard({ p }: { p: Policy }) {
  const me = useMe();
  const reason = useReasonField({ hint: "Bắt buộc khi từ chối." });
  const rows: [string, string][] = [
    ["Cách tính", CALC_MODE[p.calcMode]!],
    ["Điểm cơ bản", `D × ${fmtNum(p.pointFactor)}${p.calcMode === "KPI7" ? ", không nhân số lượng" : " × số lượng"}`],
    ["Mức nghiệm thu", [...p.acceptanceRates].sort((a, b) => Number(b) - Number(a)).map(fmtRate).join(", ")],
    ["Hệ số quy mô", p.scaleFactors.map(fmtNum).join(", ")],
    ["Điểm cộng tối đa", fmtNum(p.bonusCap)],
    ["Điểm trừ tối đa", fmtNum(p.penaltyCap)],
  ];
  return (
    <Section
      title={<span className="flex flex-wrap items-center gap-2">Phiên bản {p.versionNo}: {p.name} <ApprovalTag value={p.approvalState} /></span>}
      description={`${p.policyCode}. ${p.effectiveFromMonth ? `Hiệu lực từ tháng ${fmtMonth(p.effectiveFromMonth)}` : "Chưa có tháng hiệu lực"}${p.approver ? `, duyệt bởi ${p.approver} ngày ${fmtDate(p.approvedAt)}` : ""}`}
      actions={
        me.can.approve && p.calcMode === "KPI7" && ["DRAFT", "PROPOSED"].includes(p.approvalState) ? (
          <FormDialog
            label="Quyết định"
            icon={<Gavel />}
            variant="default"
            title={`Quyết định chính sách phiên bản ${p.versionNo}`}
            fields={[
              { name: "ok", label: "Quyết định", type: "select", required: true, options: [{ value: "1", label: "Phê duyệt" }, { value: "0", label: "Từ chối" }] },
              { name: "month", label: "Hiệu lực từ tháng", required: true, placeholder: "YYYY-MM", value: p.effectiveFromMonth ?? vnMonth(), when: (v) => str(v.ok) === "1" },
              reason,
            ]}
            submit="Xác nhận"
            done="Đã quyết định"
            onSubmit={(v) => call("POST", `/kpi/policies/${p.id}/approve`, { approve: str(v.ok) === "1", ...(str(v.ok) === "1" ? { effectiveMonth: str(v.month) } : {}), reason: str(v.reason) })}
          />
        ) : null
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <dl className="space-y-1.5">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl>
        <div>
          <ul className="space-y-1.5">
            <li className="flex items-center gap-2"><GradeTag grade="A" /> từ {fmtNum(p.aMin)} trở lên</li>
            <li className="flex items-center gap-2"><GradeTag grade="B" /> từ {fmtNum(p.bMin)} đến dưới {fmtNum(p.aMin)}</li>
            <li className="flex items-center gap-2"><GradeTag grade="C" /> từ 0 đến dưới {fmtNum(p.bMin)}</li>
          </ul>
          <p className="mt-3 text-muted-foreground">Ví dụ: {p.samples.map((s) => `${fmtNum(s.score)} là ${s.grade}`).join("; ")}</p>
        </div>
      </div>
      {p.note && <p className="mt-3 text-muted-foreground">{p.note}</p>}
    </Section>
  );
}
