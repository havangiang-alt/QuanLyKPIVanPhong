"use client";
import { Archive, ArchiveRestore, CheckCheck, Pencil, SendHorizonal, Undo2 } from "lucide-react";
import { use } from "react";
import { FormDialog, str } from "@/components/app/form-dialog";
import { JOB_LABELS, jobChanges, jobFields, ruleFacts } from "@/components/app/job-fields";
import { Facts, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { ApprovalTag, Tag } from "@/components/app/status";
import { vnMonth } from "@/domain/time";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDate, fmtMonth, fmtNum } from "@/lib/labels";
import type { getJob } from "@/server/services/catalog";

type Job = Res<typeof getJob>;

export default function JobPage({ params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent(use(params).code);
  const res = useApi<Job>(`/catalog/${encodeURIComponent(code)}`);
  return <Load res={res}>{(j) => <Body j={j} />}</Load>;
}

function Body({ j }: { j: Job }) {
  const me = useMe();
  const note = useReasonField({ label: "Ghi chú phê duyệt" });
  const why = useReasonField({ required: true, label: "Lý do" });
  const manages = me.scopes.some((s) => s.id === j.departmentId);
  const edits = me.can.admin || me.can.head;
  const latest = j.versions[0];
  const pending = j.pendingVersion;
  const draft = pending && j.versions.find((v) => v.id === pending.id);
  const base = draft ?? latest;
  const path = `/catalog/${encodeURIComponent(j.code)}`;
  return (
    <>
      <PageHeader
        back={{ href: "/catalog", label: "Danh mục công việc" }}
        title={`${j.code} – ${j.name}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {j.departmentName} · {j.category}
            {j.isArchived ? <ApprovalTag value="ARCHIVED" /> : j.officialEnabled ? <ApprovalTag value="APPROVED" /> : <Tag tone="wait">Chưa được áp dụng tính KPI</Tag>}
          </span>
        }
      >
        {edits && !j.isArchived && base && (
          <FormDialog label="Chỉnh sửa" icon={<Pencil />} wide title={`Chỉnh sửa ${j.code}`} description="Tạo phiên bản dự thảo mới. Công việc đã giao và điểm đã nghiệm thu giữ theo phiên bản cũ." fields={[...jobFields(base), { name: "why", label: "Lý do thay đổi", type: "textarea", required: true }]} submit="Lưu dự thảo" done="Đã tạo phiên bản dự thảo" onSubmit={(v) => call("PATCH", path, { changes: jobChanges(v, base), changeReason: str(v.why) })} />
        )}
        {!edits && manages && !j.isArchived && base && (
          <FormDialog label="Đề xuất chỉnh sửa" icon={<Pencil />} wide title={`Đề xuất chỉnh sửa ${j.code}`} description="Lãnh đạo xem xét và phê duyệt trước khi áp dụng." fields={[...jobFields(base), { name: "why", label: "Lý do đề xuất", type: "textarea", required: true }]} submit="Gửi đề xuất" done="Đã gửi lãnh đạo" onSubmit={(v) => call("POST", `${path}/submit`, { changes: jobChanges(v, base), note: str(v.why) })} />
        )}
        {(me.can.admin || manages) && !j.isArchived && pending?.state === "DRAFT" && <FormDialog label="Trình duyệt" icon={<SendHorizonal />} title={`Trình duyệt phiên bản ${pending.versionNo}`} fields={[{ name: "note", label: "Ghi chú", type: "textarea" }]} submit="Trình duyệt" done="Đã trình lãnh đạo" onSubmit={(v) => call("POST", `${path}/submit`, { note: str(v.note) })} />}
        {me.can.approve && !j.isArchived && pending?.state === "PROPOSED" && <FormDialog label="Trả lại" icon={<Undo2 />} title="Trả lại đề xuất" fields={[why]} submit="Trả lại" done="Đã trả lại dự thảo" onSubmit={(v) => call("POST", `${path}/reject`, { reason: str(v.reason) })} />}
        {me.can.approve && !j.isArchived && pending && <FormDialog label="Phê duyệt" icon={<CheckCheck />} variant="default" title={`Phê duyệt ${j.code}, phiên bản ${pending.versionNo}`} description="Phiên bản này được dùng để giao việc và chấm KPI từ tháng hiệu lực." fields={[{ name: "month", label: "Hiệu lực từ tháng", required: true, value: vnMonth(), placeholder: "YYYY-MM" }, note]} submit="Phê duyệt" done="Đã phê duyệt" onSubmit={(v) => call("POST", `${path}/approve`, { effectiveMonth: str(v.month), reason: str(v.reason) })} />}
        {me.can.approve && (j.isArchived
          ? <FormDialog label="Dùng lại" icon={<ArchiveRestore />} title={`Dùng lại ${j.code}`} fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Dùng lại" done="Đã khôi phục" onSubmit={(v) => call("POST", `${path}/restore`, { reason: str(v.reason) })} />
          : <FormDialog label="Ngừng sử dụng" icon={<Archive />} title={`Ngừng sử dụng ${j.code}?`} description="Mã không còn chọn được khi giao việc mới. Việc đã giao và lịch sử vẫn giữ nguyên." fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Ngừng sử dụng" danger done="Đã ngừng sử dụng" onSubmit={(v) => call("DELETE", path, { reason: str(v.reason) })} />)}
      </PageHeader>
      {!j.officialEnabled && !j.isArchived && <Notice tone="wait" title="Chưa được áp dụng tính KPI">Mã này chưa có phiên bản được lãnh đạo phê duyệt nên không chọn được khi giao việc.{j.sourceStatus ? ` Trạng thái trong tài liệu nguồn: ${j.sourceStatus}.` : ""}</Notice>}
      <Section title={`Nội dung ${j.officialEnabled ? "đang áp dụng" : "dự thảo"} (phiên bản ${j.versionNo})`}>
        <Facts items={[...JOB_LABELS.filter(([k]) => k !== "name").map(([k, label]) => [label, j[k]] as [string, string | number | null]), ["Điểm cơ bản", fmtNum(j.basePoints)], ...ruleFacts(j)]} />
        {base?.reviewNote && pending && <Notice tone="wait" title="Cần làm rõ trước khi duyệt" className="mt-4 mb-0">{base.reviewNote}</Notice>}
      </Section>
      <Section title="Lịch sử phiên bản">
        <ol className="space-y-4">
          {j.versions.map((v, i) => {
            const prev = j.versions[i + 1];
            const diff = prev ? JOB_LABELS.filter(([k]) => (v[k] ?? "") !== (prev[k] ?? "")).map(([k, label]) => [label, prev[k], v[k]] as const) : [];
            const before = prev ? ruleFacts(prev) : [];
            const ruleDiff = prev ? ruleFacts(v).map(([label, x], n) => [label, before[n]![1], x] as const).filter(([, a, b]) => a !== b) : [];
            return (
              <li key={v.id} className="border-l-2 pl-3">
                <p className="flex flex-wrap items-center gap-2 font-medium">Phiên bản {v.versionNo} <ApprovalTag value={v.approvalState} /> <span className="font-normal text-muted-foreground">D{v.complexity}{v.effectiveFromMonth ? `, hiệu lực từ ${fmtMonth(v.effectiveFromMonth)}` : ""}{v.approvalState === "APPROVED" && v.ruleset === "LEGACY" ? ", chỉ dùng cho kỳ cũ" : ""}</span></p>
                {v.changeReason && <p>Lý do: {v.changeReason}</p>}
                {[...diff, ...ruleDiff].map(([label, a, b]) => <p key={label} className="whitespace-pre-line text-muted-foreground">{label}: <span className="line-through">{a || "(trống)"}</span> → <span className="text-foreground">{b || "(trống)"}</span></p>)}
                <p className="text-xs text-muted-foreground">Tạo {fmtDate(v.createdAt)}{v.approver ? `, duyệt bởi ${v.approver} ngày ${fmtDate(v.approvedAt)}` : v.approvalState === "APPROVED" ? ", đã duyệt theo tài liệu nguồn" : ""}</p>
              </li>
            );
          })}
        </ol>
      </Section>
    </>
  );
}
