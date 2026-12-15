"use client";
import { ArrowUpCircle, Check, Gavel, MessageSquareReply } from "lucide-react";
import Link from "next/link";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate, fmtDateTime, fmtKpi, fmtMonth, fmtRate } from "@/lib/labels";
import type { listAppeals } from "@/server/services/disputes";
import type { listPolicies } from "@/server/services/policy";
import { FilterBar, Pick, useFilters } from "./filters";
import { FormDialog, str } from "./form-dialog";
import { Empty, Load, Notice } from "./page";
import { useMe, useReasonField } from "./session";
import { AppealTag, OverdueTag } from "./status";

type Appeal = Res<typeof listAppeals>["items"][number];
const OPEN = ["OPEN", "RESPONDED", "ESCALATED"];

export function Appeals({ mine }: { mine: boolean }) {
  const [f, set] = useFilters({ status: mine ? "" : "OPEN_ALL" });
  const res = useApi<Res<typeof listAppeals>>(`/appeals${qs({ mine: mine ? "1" : "", status: f.status === "all" ? "" : f.status })}`);
  return (
    <>
      <FilterBar>
        <Pick label="Tình trạng" value={f.status || "all"} onChange={(v) => set({ status: v === "all" && mine ? "" : v })} options={[{ value: "all", label: "Tất cả" }, { value: "OPEN_ALL", label: "Chưa giải quyết" }, { value: "CLOSED", label: "Đã kết thúc" }]} />
      </FilterBar>
      <Load res={res}>
        {(d) => {
          const open = d.items.filter((a) => OPEN.includes(a.status)).length;
          return (
            <>
              {!mine && open > 0 && <Notice tone="wait">Chưa thể khóa KPI tháng; còn {open} phản hồi chưa xử lý.</Notice>}
              {d.items.length ? <ul className="space-y-3">{d.items.map((a) => <AppealCard key={a.id} a={a} mine={mine} />)}</ul> : <div className="rounded-lg border bg-card"><Empty title="Không có khiếu nại">{mine ? "Muốn khiếu nại, mở việc đã nghiệm thu hoặc KPI tháng đã khóa rồi chọn Khiếu nại." : undefined}</Empty></div>}
            </>
          );
        }}
      </Load>
    </>
  );
}

function AppealCard({ a, mine }: { a: Appeal; mine: boolean }) {
  const me = useMe();
  const reason = useReasonField({ required: true, label: "Nội dung quyết định" });
  const decides = !mine && a.canDecide && OPEN.includes(a.status);
  const policies = useApi<{ items: Res<typeof listPolicies> }>(decides ? "/kpi/policies" : null);
  const rates = policies.data?.items.find((p) => p.approvalState === "APPROVED" && (p.effectiveFromMonth ?? "") <= a.performanceMonth)?.acceptanceRates ?? [];
  const about = a.taskId ? (
    <Link href={`${mine ? "/my" : ""}/tasks/${a.taskId}`} className="text-primary hover:underline">{a.jobCode} – {a.taskTitle}</Link>
  ) : (
    `KPI tháng ${fmtMonth(a.performanceMonth)}: ${fmtKpi(a.scoreKpi)}%, loại ${a.scoreGrade}`
  );
  return (
    <li className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{a.code}</span>
        <AppealTag value={a.status} />
        {a.isOverdue && <OverdueTag />}
        <span className="text-muted-foreground">Gửi {fmtDateTime(a.createdAt)}{a.dueAt ? `, hạn giải quyết ${fmtDate(a.dueAt)}` : ""}</span>
      </div>
      {!mine && <p className="mt-2 font-medium">{a.fullName} <span className="font-normal text-muted-foreground">({a.employeeCode}, {a.departmentName})</span></p>}
      <p className="mt-1">{about}{a.taskId && <span className="text-muted-foreground"> · tháng {fmtMonth(a.performanceMonth)} · hiện tại {fmtRate(a.currentRate)}, {fmt(a.currentPoints)}/{fmt(a.assignedPoints)} điểm</span>}</p>
      <dl className="mt-3 space-y-2">
        <Line label="Lý do khiếu nại" text={a.reason} />
        <Line label={`Giải trình của phụ trách${a.respondedAt ? ` (${fmtDateTime(a.respondedAt)})` : ""}`} text={a.responseText} />
        <Line label="Lý do chuyển lãnh đạo" text={a.escalationReason} />
        <Line label={`Quyết định${a.decidedBy ? ` của ${a.decidedBy}` : ""}${a.decidedAt ? ` (${fmtDateTime(a.decidedAt)})` : ""}`} text={a.decisionText} />
      </dl>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {mine && a.status === "RESPONDED" && <FormDialog label="Đồng ý với giải trình" icon={<Check />} title="Đồng ý với giải trình?" description="Khiếu nại sẽ kết thúc và kết quả được giữ nguyên." submit="Đồng ý" done="Đã kết thúc khiếu nại" onSubmit={() => call("PATCH", `/appeals/${a.id}`, { action: "ACCEPT" })} />}
        {mine && ["OPEN", "RESPONDED"].includes(a.status) && <FormDialog label="Chuyển lãnh đạo" icon={<ArrowUpCircle />} title="Chuyển lãnh đạo quyết định" fields={[{ name: "reason", label: "Lý do chưa đồng ý", type: "textarea", required: true }]} submit="Chuyển" done="Đã chuyển lãnh đạo công ty" onSubmit={(v) => call("POST", `/appeals/${a.id}/escalate`, { reason: str(v.reason) })} />}
        {!mine && !a.isMine && a.status === "OPEN" && <FormDialog label="Giải trình" icon={<MessageSquareReply />} title={`Giải trình khiếu nại ${a.code}`} description="Nhân viên có thể đồng ý hoặc chuyển lãnh đạo quyết định." fields={[{ name: "text", label: "Nội dung giải trình", type: "textarea", rows: 5, required: true }]} submit="Gửi giải trình" done="Đã gửi giải trình" onSubmit={(v) => call("PATCH", `/appeals/${a.id}`, { action: "RESPOND", text: str(v.text) })} />}
        {decides && (
          <FormDialog
            label="Quyết định"
            icon={<Gavel />}
            variant="default"
            title={`Quyết định khiếu nại ${a.code}`}
            description={a.assignmentId ? `Kết quả hiện tại: ${fmtRate(a.currentRate)}, ${fmt(a.currentPoints)} điểm.` : "Muốn thay đổi KPI tháng đã khóa, lập bản hiệu chỉnh trong màn hình Phê duyệt và khóa."}
            fields={[
              { name: "outcome", label: "Kết quả", type: "select", required: true, options: [{ value: "DECIDED", label: "Chấp nhận khiếu nại" }, { value: "REJECTED", label: "Không chấp nhận, giữ kết quả" }] },
              { name: "rate", label: "Mức nghiệm thu mới", type: "select", value: "", options: [{ value: "", label: "Giữ nguyên" }, ...rates.map((x) => ({ value: String(Number(x)), label: fmtRate(x) }))], when: (v) => str(v.outcome) === "DECIDED" && !!a.assignmentId },
              reason,
            ]}
            submit="Ban hành quyết định"
            done="Đã quyết định"
            onSubmit={(v) => call("POST", `/appeals/${a.id}/decide`, { outcome: str(v.outcome), reason: str(v.reason), newRate: str(v.outcome) === "DECIDED" && str(v.rate) !== "" ? str(v.rate) : null })}
          />
        )}
        {!mine && me.can.approve && !a.canDecide && OPEN.includes(a.status) && <p className="text-muted-foreground">Anh/chị đã nghiệm thu việc này hoặc là người gửi nên không được tự quyết định khiếu nại.</p>}
      </div>
    </li>
  );
}

const Line = ({ label, text }: { label: string; text: string | null }) =>
  text ? <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-line">{text}</dd></div> : null;
