"use client";
import { Gavel, Plus } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import type { Field } from "@/components/app/fields";
import { FilterBar, monthOptions, Pick, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { AdjustmentTag, ExceptionTag } from "@/components/app/status";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { vnMonth } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { ADJUSTMENT_KIND, EXCEPTION_TYPE, fmt, fmtDate, fmtMonth, fmtNum, RESOLUTION } from "@/lib/labels";
import type { listAdjustments, listExceptions } from "@/server/services/disputes";
import type { listEmployees } from "@/server/services/org";

type Exc = Res<typeof listExceptions>["items"][number];
type Adj = Res<typeof listAdjustments>["items"][number];

export default function Exceptions() {
  const [f, set] = useFilters({ tab: "exceptions", month: "" });
  const staff = useApi<Res<typeof listEmployees>>("/employees");
  const who: Field = { name: "who", label: "Nhân viên", type: "select", required: true, options: (staff.data?.items ?? []).filter((e) => e.employmentStatus !== "INACTIVE").map((e) => ({ value: e.id, label: `${e.fullName} (${e.departmentName})` })) };
  const month: Field = { name: "month", label: "Tháng", type: "select", required: true, value: f.month || vnMonth(), options: monthOptions(vnMonth(), 6, 1) };
  const adj = f.tab === "adjustments";
  return (
    <>
      <PageHeader title="Ngoại lệ và điểm cộng/trừ" description="Mọi khoản phải có căn cứ và được lãnh đạo quyết định trước khi ảnh hưởng tới KPI.">
        {adj ? (
          <FormDialog
            label="Đề xuất điểm cộng/trừ"
            icon={<Plus />}
            variant="default"
            size="default"
            title="Đề xuất điểm cộng/trừ"
            fields={[
              who,
              month,
              { name: "kind", label: "Loại", type: "select", required: true, options: Object.entries(ADJUSTMENT_KIND).map(([value, label]) => ({ value, label })) },
              { name: "amount", label: "Số điểm phần trăm", type: "number", required: true, hint: "Chỉ dùng được ở tháng mà chính sách KPI cho phép điểm cộng/trừ. Quy tắc 7 nhóm mặc định không áp dụng." },
              { name: "source", label: "Căn cứ (biên bản, quyết định, mã việc)", required: true },
              { name: "reason", label: "Lý do", type: "textarea", required: true },
            ]}
            submit="Gửi đề xuất"
            done="Đã gửi lãnh đạo duyệt"
            onSubmit={(v) => call("POST", "/adjustments", { employeeId: str(v.who), performanceMonth: str(v.month), adjustmentKind: str(v.kind), amount: str(v.amount), reason: str(v.reason), sourceRef: str(v.source) })}
          />
        ) : (
          <FormDialog
            label="Đề nghị xét ngoại lệ"
            icon={<Plus />}
            variant="default"
            size="default"
            title="Đề nghị xét ngoại lệ"
            description="Dùng khi nhân viên thiếu việc khách quan, nghỉ hợp lệ hoặc gặp lỗi hệ thống."
            fields={[
              who,
              month,
              { name: "type", label: "Loại ngoại lệ", type: "select", required: true, options: Object.entries(EXCEPTION_TYPE).filter(([k]) => k !== "TASK_CANCELLED").map(([value, label]) => ({ value, label })) },
              { name: "reason", label: "Lý do và căn cứ", type: "textarea", required: true },
              { name: "proposal", label: "Đề xuất xử lý", type: "textarea" },
            ]}
            submit="Gửi đề nghị"
            done="Đã gửi lãnh đạo quyết định"
            onSubmit={(v) => call("POST", "/exceptions", { employeeId: str(v.who), performanceMonth: str(v.month), exceptionType: str(v.type), reason: str(v.reason), proposedResolution: str(v.proposal) })}
          />
        )}
      </PageHeader>
      <Tabs value={f.tab} onValueChange={(tab) => set({ tab })} className="mb-4">
        <TabsList>
          <TabsTrigger value="exceptions">Ngoại lệ</TabsTrigger>
          <TabsTrigger value="adjustments">Điểm cộng/trừ</TabsTrigger>
        </TabsList>
      </Tabs>
      <FilterBar><Pick label="Tháng" value={f.month} onChange={(m) => set({ month: m })} all="Tất cả" options={monthOptions(vnMonth(), 12, 1)} /></FilterBar>
      {adj ? <Adjustments month={f.month} /> : <ExceptionList month={f.month} />}
    </>
  );
}

function ExceptionList({ month }: { month: string }) {
  const me = useMe();
  const res = useApi<Res<typeof listExceptions>>(`/exceptions${qs({ month })}`);
  return (
    <Load res={res}>
      {(d) => (
        <Section flush>
          <DataTable
            rows={d.items}
            rowKey={(x) => x.id}
            empty="Không có ngoại lệ"
            cols={[
              { key: "n", header: "Nhân viên", mobile: "title", sort: (x) => x.fullName, cell: (x) => <><span className="font-medium">{x.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{x.employeeCode} · {x.departmentName}</span></> },
              { key: "m", header: "Tháng", sort: (x) => x.performanceMonth, cell: (x) => fmtMonth(x.performanceMonth) },
              { key: "t", header: "Loại", cell: (x) => EXCEPTION_TYPE[x.exceptionType] },
              { key: "r", header: "Căn cứ", className: "min-w-56", cell: (x) => <>{x.taskTitle && <span className="block font-medium">{x.taskTitle}</span>}{x.reason}{x.proposedResolution && <span className="block text-muted-foreground">Đề xuất: {x.proposedResolution}</span>}</> },
              { key: "g", header: "G / T", num: true, cell: (x) => `${fmt(x.assigned)} / ${x.target ? fmt(x.target) : "chưa duyệt"}` },
              { key: "s", header: "Tình trạng", className: "min-w-44", cell: (x) => <><ExceptionTag value={x.status} />{x.decisionText && <span className="mt-1 block">{x.resolution && <strong>{RESOLUTION[x.resolution]}{x.resolution === "ADJUST_TARGET" ? ` (${fmt(x.oldTarget)} → ${fmt(x.newTarget)})` : ""}. </strong>}{x.decisionText}<span className="block text-xs text-muted-foreground">{x.decidedByName}, {fmtDate(x.decidedAt)}</span></span>}</> },
              { key: "x", header: "Thao tác", mobile: "bare", cell: (x) => (me.can.approve && x.status === "OPEN" ? x.employeeId === me.employeeId ? <span className="text-muted-foreground">Không tự quyết định cho mình</span> : <Decide x={x} /> : null) },
            ]}
          />
        </Section>
      )}
    </Load>
  );
}

function Decide({ x }: { x: Exc }) {
  const reason = useReasonField({ required: true, label: "Nội dung quyết định" });
  const cancel = x.exceptionType === "TASK_CANCELLED";
  const options = cancel
    ? [{ value: "yes", label: "Xác nhận hủy việc, loại khỏi điểm giao" }, { value: "no", label: "Không chấp thuận, mở lại công việc" }]
    : [{ value: "KEEP_TARGET", label: "Chấp thuận, giữ điểm tối thiểu" }, { value: "ADJUST_TARGET", label: "Chấp thuận, điều chỉnh điểm tối thiểu" }, ...(x.exceptionType === "VALID_LEAVE" ? [{ value: "NOT_EVALUATED", label: "Nghỉ trọn tháng: không đánh giá" }] : []), { value: "no", label: "Không chấp thuận" }];
  return (
    <FormDialog
      label="Quyết định"
      icon={<Gavel />}
      title={`Quyết định ngoại lệ: ${x.fullName}`}
      description={`Tháng ${fmtMonth(x.performanceMonth)}. Điểm giao ${fmt(x.assigned)}, điểm tối thiểu ${x.target ? fmt(x.target) : "chưa duyệt"}.`}
      fields={[
        { name: "choice", label: "Quyết định", type: "select", required: true, options },
        { name: "target", label: "Điểm tối thiểu mới", type: "number", required: true, when: (v) => str(v.choice) === "ADJUST_TARGET" },
        reason,
      ]}
      submit="Ban hành quyết định"
      done="Đã quyết định"
      onSubmit={(v) => {
        const c = str(v.choice);
        return call("POST", `/exceptions/${x.id}/decide`, { approve: c !== "no", ...(c === "KEEP_TARGET" || c === "ADJUST_TARGET" || c === "NOT_EVALUATED" ? { resolution: c } : {}), ...(c === "ADJUST_TARGET" ? { newTarget: str(v.target) } : {}), reason: str(v.reason) });
      }}
    >
      {(v) => str(v.choice) === "KEEP_TARGET" && x.target && Number(x.assigned) < Number(x.target) ? <Notice tone="wait" className="mb-0">Điểm giao thấp hơn điểm tối thiểu. Giữ mục tiêu nghĩa là KPI vẫn tính trên {fmt(x.target)} điểm.</Notice> : null}
    </FormDialog>
  );
}

function Adjustments({ month }: { month: string }) {
  const me = useMe();
  const res = useApi<Res<typeof listAdjustments>>(`/adjustments${qs({ month })}`);
  return (
    <Load res={res}>
      {(d) => (
        <Section flush>
          <DataTable
            rows={d.items}
            rowKey={(x) => x.id}
            empty="Không có đề xuất điểm cộng/trừ"
            cols={[
              { key: "n", header: "Nhân viên", mobile: "title", sort: (x) => x.fullName, cell: (x) => <><span className="font-medium">{x.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{x.employeeCode} · {x.departmentName}</span></> },
              { key: "m", header: "Tháng", sort: (x) => x.performanceMonth, cell: (x) => fmtMonth(x.performanceMonth) },
              { key: "a", header: "Khoản", cell: (x) => <strong className="whitespace-nowrap">{ADJUSTMENT_KIND[x.adjustmentKind]} {fmtNum(x.amount)}</strong> },
              { key: "r", header: "Lý do và căn cứ", className: "min-w-56", cell: (x) => <>{x.reason}<span className="block text-muted-foreground">Căn cứ: {x.sourceRef}</span></> },
              { key: "s", header: "Tình trạng", cell: (x) => <><AdjustmentTag value={x.status} />{x.decisionNote && <span className="mt-1 block">{x.decisionNote}</span>}{x.approvedByName && <span className="block text-xs text-muted-foreground">{x.approvedByName}, {fmtDate(x.approvedAt)}</span>}</> },
              { key: "x", header: "Thao tác", mobile: "bare", cell: (x) => (me.can.approve && x.status === "PROPOSED" ? x.employeeId === me.employeeId ? <span className="text-muted-foreground">Không tự quyết định cho mình</span> : <DecideAdjustment x={x} /> : null) },
            ]}
          />
        </Section>
      )}
    </Load>
  );
}

function DecideAdjustment({ x }: { x: Adj }) {
  const reason = useReasonField({ hint: "Bắt buộc khi từ chối." });
  return (
    <FormDialog
      label="Quyết định"
      icon={<Gavel />}
      title={`${ADJUSTMENT_KIND[x.adjustmentKind]} ${fmtNum(x.amount)}: ${x.fullName}`}
      description={x.reason}
      fields={[{ name: "ok", label: "Quyết định", type: "select", required: true, options: [{ value: "1", label: "Duyệt" }, { value: "0", label: "Từ chối" }] }, reason]}
      submit="Xác nhận"
      done="Đã quyết định"
      onSubmit={(v) => call("POST", `/adjustments/${x.id}/approve`, { approve: str(v.ok) === "1", reason: str(v.reason) })}
    />
  );
}
