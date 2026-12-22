"use client";
import { ArrowLeftRight, CalendarClock, CheckCheck, Download, FileUp, Flag, MessageSquareWarning, Pencil, PlusCircle, RotateCcw, Send, Siren, Trash2, TriangleAlert, XOctagon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { vnDate } from "@/domain/time";
import { act, call, download, errorText, refreshAll, type Res, useApi } from "@/lib/client";
import { ADJUSTMENT_KIND, CANCEL_KIND, fmt, fmtDate, fmtDateTime, fmtMonth, fmtNum, fmtRate, PRIORITY, SEVERITY, TASK_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { getTaskDetail } from "@/server/services/execution";
import type { listEmployees } from "@/server/services/org";
import type { listTasks } from "@/server/services/tasks";
import { FormDialog, list, str, type Values } from "./form-dialog";
import { Empty, Facts, Load, Notice, PageHeader, Section } from "./page";
import { useReasonField } from "./session";
import { FindingTag, OverdueTag, PriorityTag, SeverityTag, Tag, TaskTag } from "./status";

export type Detail = Res<typeof getTaskDetail>;
type Asg = Detail["assignments"][number];

const CLOSED = ["CHO_NGHIEM_THU", "DA_NGHIEM_THU", "DA_HUY"];
const KIND: Record<string, string> = { STATUS: "Chuyển trạng thái", PROGRESS: "Cập nhật tiến độ", COMMENT: "Ghi chú", DEADLINE: "Đổi hạn", SUBMIT: "Đề nghị hoàn thành", REVIEW: "Nghiệm thu", REOPEN: "Mở lại", DECISION: "Điều phối" };

export function TaskDetail({ id, mine }: { id: string; mine: boolean }) {
  const res = useApi<Detail>(`/tasks/${id}`);
  return <Load res={res}>{(t) => <Body t={t} mine={mine} />}</Load>;
}

function Body({ t, mine }: { t: Detail; mine: boolean }) {
  const manage = t.canManage && !mine;
  const draft = t.publishState === "DRAFT";
  const own = t.assignments.find((a) => a.employeeId === t.myEmployeeId);
  const shown = mine ? (own ? [own] : []) : t.assignments;
  return (
    <>
      <PageHeader
        back={mine ? { href: "/my/tasks", label: "Việc của tôi" } : t.workPlanId ? { href: `/work-plans/${t.workPlanId}`, label: "Kế hoạch tuần" } : { href: "/tasks", label: "Danh sách công việc" }}
        title={t.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{t.jobCode} · {t.departmentName}</span>
            {draft ? <Tag tone="wait" icon={Pencil}>Nháp, chưa giao</Tag> : <TaskTag value={mine && own ? own.status : t.status} />}
            {t.isOverdue && <OverdueTag />}
            <PriorityTag value={t.priority} />
            {t.adHocReason && <Tag>Việc đột xuất</Tag>}
            {t.backfillReason && <Tag tone="info">Ghi nhận bổ sung</Tag>}
          </span>
        }
      >
        {manage && (draft ? <DraftActions t={t} /> : <ManagerActions t={t} />)}
        {mine && t.canManage && <Button asChild size="sm" variant="outline"><Link href={`/tasks/${t.id}`}>Mở màn hình phụ trách</Link></Button>}
      </PageHeader>
      {t.status === "DA_HUY" && <Notice tone="wait" title={`Đã hủy: ${CANCEL_KIND[t.cancellationKind ?? ""] ?? ""}`}>{t.cancellationReason}</Notice>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          {shown.map((a) => <AssignmentCard key={a.id} t={t} a={a} mine={mine} manage={manage} />)}
          <Section title="Nội dung công việc">
            <Facts
              items={[
                ["Công việc trong danh mục", <Link key="j" href={`/catalog/${t.jobCode}`} className="text-primary hover:underline">{t.jobCode} – {t.jobName}</Link>],
                ["Khu vực / ca / phạm vi", t.scopeKey],
                ["Kết quả cần bàn giao", t.expectedOutput],
                ["Ghi chú của phụ trách", t.managerNotes],
                ["Bắt đầu", fmtDateTime(t.startAt)],
                ["Hạn hoàn thành", fmtDateTime(t.dueAt)],
                ["Kỳ ghi điểm", `Tháng ${fmtMonth(t.performanceMonth)}`],
                ["Minh chứng", t.evidenceRequired ? "Bắt buộc" : "Không bắt buộc"],
                ...(t.adHocReason ? [["Lý do giao đột xuất", t.adHocReason] as [string, string]] : []),
                ...(t.backfillReason ? [["Lý do ghi nhận bổ sung", t.backfillReason] as [string, string]] : []),
                ...(t.duplicateReason ? [["Lý do giao trùng phạm vi", t.duplicateReason] as [string, string]] : []),
              ]}
            />
            {t.criteria.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs text-muted-foreground">Tiêu chí chấm theo danh mục</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">{t.criteria.map((c, i) => <li key={i}>{c.text}{c.critical && <strong> (trọng yếu: không đạt thì không được chấm 100%)</strong>}</li>)}</ul>
              </div>
            )}
            {t.checklist.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs text-muted-foreground">Tiêu chí nghiệm thu</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">{t.checklist.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </div>
            )}
          </Section>
        </div>
        <div className="min-w-0">
          <Section title="Cách tính điểm">
            <dl className="space-y-1.5">
              {(
                [
                  ["Độ phức tạp (D)", t.complexity],
                  [`Điểm chuẩn (D × ${fmtNum(t.pointFactor)})`, fmtNum(t.basePoints)],
                  ...(t.calcMode === "KPI7" ? [] : [[`Số lượng (U), ${t.unit}`, fmtNum(t.unitQuantity)] as [string, string]]),
                  ["Hệ số quy mô (Q)", fmtNum(t.scaleFactor)],
                ] as [string, string | number][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="num">{v}</dd></div>
              ))}
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>Điểm cả gói</dt><dd className="num">{fmt(t.totalPoints)}</dd></div>
            </dl>
            {t.scaleReason && <p className="mt-2 text-muted-foreground">Lý do hệ số quy mô: {t.scaleReason}</p>}
            {mine && t.memberCount > 1 && <p className="mt-2 text-muted-foreground">Gói việc chia cho {t.memberCount} người. Anh/chị chỉ xem được phần của mình.</p>}
          </Section>
          {t.decisions.length > 0 && (
            <Section title="Quyết định điều phối">
              <ul className="space-y-3">
                {t.decisions.map((d) => (
                  <li key={d.id} className="border-l-2 pl-3">
                    <p className="font-medium">{decisionText(d)}</p>
                    <p>{d.reason}</p>
                    <p className="text-xs text-muted-foreground">{d.decidedByName}, {fmtDateTime(d.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {t.findings.length > 0 && (
            <Section title="Kiểm tra chất lượng">
              <ul className="space-y-2">{t.findings.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2"><SeverityTag value={x.severity} /><FindingTag value={x.status} /><span>{x.description}</span></li>)}</ul>
            </Section>
          )}
          <Section title="Nhật ký">
            {t.timeline.length ? (
              <ol className="space-y-3.5">
                {[...t.timeline].reverse().map((e) => (
                  <li key={e.id} className="border-l-2 pl-3">
                    <p className="font-medium">
                      {KIND[e.kind] ?? e.kind}
                      {e.newStatus && e.newStatus !== e.oldStatus ? `: ${TASK_STATUS[e.newStatus]}` : ""}
                      {e.kind === "PROGRESS" && e.percent !== null ? `: ${e.percent}%` : ""}
                    </p>
                    {typeof e.meta?.oldDue === "string" && typeof e.meta.newDue === "string" && <p>{fmtDateTime(e.meta.oldDue)} → {fmtDateTime(e.meta.newDue)}</p>}
                    {e.note && <p className="break-words whitespace-pre-line">{e.note}</p>}
                    <p className="text-xs text-muted-foreground">
                      {e.actor}, {fmtDateTime(e.createdAt)}
                      {!mine && t.assignments.length > 1 && e.assignmentId ? ` · việc của ${t.assignments.find((a) => a.id === e.assignmentId)?.fullName ?? ""}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            ) : <p className="text-muted-foreground">Chưa có cập nhật.</p>}
          </Section>
        </div>
      </div>
    </>
  );
}

function decisionText(d: Detail["decisions"][number]) {
  const [o, n] = [d.oldData as Record<string, string>, d.newData as Record<string, string>];
  if (d.decisionType === "PRIORITY") return `Ưu tiên: ${PRIORITY[o.priority!]} → ${PRIORITY[n.priority!]}`;
  if (d.decisionType === "REASSIGN") return `Chuyển giao: ${o.name} → ${n.name}`;
  return `Hạn: ${fmtDateTime(o.dueAt)} → ${fmtDateTime(n.dueAt)}`;
}

function AssignmentCard({ t, a, mine, manage }: { t: Detail; a: Asg; mine: boolean; manage: boolean }) {
  const files = t.files.filter((f) => f.assignmentId === a.id);
  const sub = t.submissions.find((s) => s.assignmentId === a.id);
  const reviews = t.reviews.filter((r) => r.assignmentId === a.id);
  const last = reviews[0];
  const self = a.employeeId === t.myEmployeeId;
  const accepted = a.status === "DA_NGHIEM_THU";
  const published = t.publishState === "PUBLISHED";
  return (
    <Section
      title={mine ? "Phần việc của tôi" : `${a.fullName} (${a.employeeCode})${t.memberCount > 1 && a.isLead ? ", đầu mối chính" : ""}`}
      actions={<TaskTag value={a.status} />}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Small label="Điểm được giao" value={fmt(a.assignedPoints)} />
        <Small label="Điểm đạt" value={accepted ? fmt(a.awardedPoints) : "Chưa nghiệm thu"} />
        <Small label="Mức nghiệm thu" value={accepted ? fmtRate(a.rate) : "—"} />
        <Small label="Tiến độ" value={`${a.percent}%`} />
      </div>
      {a.status === "CHO_NGHIEM_THU" && mine && <Notice tone="wait" title="Đang chờ phụ trách nghiệm thu">{fmt(a.assignedPoints)} điểm là điểm dự kiến, chưa phải điểm đạt. Anh/chị sẽ nhận thông báo khi có kết quả.</Notice>}
      {a.status === "TAM_DUNG" && a.pauseReviewDate && <Notice tone="wait">Tạm dừng, rà soát lại vào {fmtDate(a.pauseReviewDate)}.</Notice>}
      {last?.outcome === "RETURN_FOR_REVISION" && !CLOSED.includes(a.status) && <Notice tone="bad" title="Cần bổ sung trước khi nghiệm thu">{last.comment}</Notice>}
      {sub && (
        <div className="mb-4">
          <h3 className="text-xs text-muted-foreground">Nội dung đề nghị hoàn thành (lần {sub.versionNo}, {fmtDateTime(sub.submittedAt)})</h3>
          <p className="mt-0.5 whitespace-pre-line">{sub.completionNote}</p>
        </div>
      )}
      {accepted && last?.comment && (
        <div className="mb-4">
          <h3 className="text-xs text-muted-foreground">Nhận xét nghiệm thu ({last.reviewer}, {fmtDateTime(last.reviewedAt)})</h3>
          <p className="mt-0.5 whitespace-pre-line">{last.comment}</p>
        </div>
      )}
      {(files.length > 0 || t.evidenceRequired) && (
        <div className="mb-4">
          <h3 className="mb-1 text-xs text-muted-foreground">Minh chứng</h3>
          <p className="mb-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 print:hidden">Lưu ý: mỗi ảnh (JPG, PNG) tối đa {MAX_IMAGE_KB} KB; tệp PDF, DOCX, XLSX tối đa 10 MB.</p>
          {files.length ? (
            <ul className="space-y-1">
              {files.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => download(`/evidence/${f.id}/download`)} className="inline-flex max-w-full items-center gap-1.5 text-left text-primary hover:underline">
                    <Download aria-hidden className="size-4 shrink-0" />
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{fmtNum(Math.max(0.1, Math.round(f.byteSize / 104857.6) / 10))} MB</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground">Chưa có tệp nào.</p>}
        </div>
      )}
      {reviews.length > 1 && (
        <details className="mb-4">
          <summary className="w-fit text-primary">Các lần nghiệm thu ({reviews.length})</summary>
          <ul className="mt-2 space-y-2">
            {reviews.map((r) => (
              <li key={r.id} className="border-l-2 pl-3">
                Lần {r.reviewVersion}: {r.outcome === "ACCEPT" ? `${fmtRate(r.acceptanceRate)}, ${fmt(r.awardedPointsSnapshot)} điểm` : "Trả lại bổ sung"}
                {r.criteriaResults?.some((c) => !c.passed) && <span className="block">Chưa đạt: {r.criteriaResults.filter((c) => !c.passed).map((c) => c.text).join("; ")}</span>}
                {r.comment && <span className="block">{r.comment}</span>}
                <span className="block text-xs text-muted-foreground">{r.reviewer}, {fmtDateTime(r.reviewedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden print:hidden">
        {mine && published && self && <MyActions t={t} a={a} hasFile={files.length > 0} />}
        {manage && published && a.status === "CHO_NGHIEM_THU" && (self ? <p className="text-muted-foreground">Anh/chị không được tự nghiệm thu việc của mình; lãnh đạo công ty sẽ nghiệm thu.</p> : <ReviewActions t={t} a={a} />)}
        {manage && published && (t.transitions[a.id]?.manager.length ?? 0) > 0 && <ProgressDialog t={t} a={a} actor="manager" />}
        {manage && published && !CLOSED.includes(a.status) && <Reassign t={t} a={a} />}
        {manage && accepted && !self && t.calcMode !== "KPI7" && <AdjustDialog t={t} a={a} />}
        {manage && t.canApprove && ["DA_NGHIEM_THU", "DA_HUY"].includes(a.status) && <Reopen t={t} a={a} />}
      </div>
    </Section>
  );
}

const Small = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="font-semibold">{value}</div>
  </div>
);

function MyActions({ t, a, hasFile }: { t: Detail; a: Asg; hasFile: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: unknown, ok: string) => {
    setBusy(true);
    await act(() => call("POST", path, body), ok);
    setBusy(false);
  };
  const open = !CLOSED.includes(a.status);
  const lastReview = t.reviews.find((r) => r.assignmentId === a.id);
  return (
    <>
      {!a.acknowledgedAt && open && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/me/tasks/${a.id}/acknowledge`, {}, "Đã xác nhận nhận việc")}><CheckCheck /> Đã nhận việc</Button>}
      {a.status === "CHUA_THUC_HIEN" && <Button size="sm" disabled={busy} onClick={() => run(`/me/tasks/${a.id}/progress`, { status: "DANG_THUC_HIEN" }, "Đã bắt đầu thực hiện")}>Bắt đầu thực hiện</Button>}
      {a.status === "DANG_THUC_HIEN" && (
        <FormDialog
          label="Đề nghị hoàn thành"
          icon={<Send />}
          variant="default"
          title="Đề nghị hoàn thành"
          description={t.evidenceRequired && !hasFile ? "Việc này bắt buộc có minh chứng. Tải tệp lên trước khi gửi." : "Sau khi gửi, anh/chị không sửa được nội dung cho tới khi phụ trách nghiệm thu hoặc trả lại."}
          fields={[{ name: "note", label: "Kết quả đã thực hiện", type: "textarea", rows: 4, required: true, placeholder: "Nêu kết quả, số lượng, địa điểm hoặc nội dung cần lưu ý" }]}
          submit="Gửi nghiệm thu"
          done="Đã gửi. Phụ trách sẽ nghiệm thu."
          onSubmit={(v) => call("POST", `/me/tasks/${a.id}/submit`, { completionNote: str(v.note) })}
        />
      )}
      {open && <Upload assignmentId={a.id} />}
      {open && <ProgressDialog t={t} a={a} actor="employee" />}
      {a.status === "DA_NGHIEM_THU" && (
        <FormDialog
          label="Khiếu nại kết quả"
          icon={<MessageSquareWarning />}
          title="Khiếu nại kết quả nghiệm thu"
          description={`Kết quả hiện tại: ${fmtRate(a.rate)}, ${fmt(a.awardedPoints)} điểm${lastReview ? `, nghiệm thu bởi ${lastReview.reviewer}` : ""}.`}
          fields={[{ name: "reason", label: "Lý do và căn cứ", type: "textarea", rows: 5, required: true }]}
          submit="Gửi khiếu nại"
          done="Đã gửi khiếu nại. Theo dõi tại mục Khiếu nại của tôi."
          onSubmit={(v) => call("POST", "/appeals", { assignmentId: a.id, reason: str(v.reason) })}
        />
      )}
    </>
  );
}

/** Giới hạn ảnh minh chứng, khớp MAX_IMAGE_BYTES ở máy chủ. */
const MAX_IMAGE_KB = 512;

function Upload({ assignmentId }: { assignmentId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const send = async (files: FileList) => {
    let n = 0;
    for (const file of files) {
      // Báo ngay, không cần tải lên mới biết ảnh quá lớn. Máy chủ vẫn kiểm tra lại.
      if (/\.(jpe?g|png)$/i.test(file.name) && file.size > MAX_IMAGE_KB * 1024) {
        toast.error(`${file.name}: ảnh vượt quá ${MAX_IMAGE_KB} KB. Hãy nén hoặc thu nhỏ ảnh trước khi tải lên.`);
        continue;
      }
      setBusy(file.name);
      try {
        const i = await call<{ id: string; uploadUrl: string }>("POST", "/evidence/upload-intent", { assignmentId, fileName: file.name, byteSize: file.size });
        const r = await fetch(i.uploadUrl, { method: "PUT", body: file, credentials: "same-origin" });
        if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message: string } } | null)?.error?.message ?? "Tải tệp không thành công.");
        await call("POST", "/evidence/complete", { id: i.id });
        n++;
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error && e.constructor === Error ? e.message : errorText(e)}`);
      }
    }
    setBusy(null);
    if (input.current) input.current.value = "";
    if (n) {
      toast.success(`Đã tải ${n} tệp minh chứng`);
      await refreshAll();
    }
  };
  return (
    <>
      <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Chọn tệp minh chứng" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,image/jpeg,image/png" onChange={(e) => e.target.files?.length && void send(e.target.files)} />
      <Button size="sm" variant="outline" disabled={!!busy} onClick={() => input.current?.click()} title={`PDF, JPG, PNG, DOCX, XLSX; mỗi tệp tối đa 10 MB, riêng ảnh tối đa ${MAX_IMAGE_KB} KB`}>
        <FileUp /> {busy ? `Đang tải ${busy.slice(0, 20)}…` : "Tải minh chứng"}
      </Button>
      <span className="self-center text-xs font-medium text-amber-700 dark:text-amber-400">Ảnh tối đa {MAX_IMAGE_KB} KB</span>
    </>
  );
}

function ProgressDialog({ t, a, actor }: { t: Detail; a: Asg; actor: "employee" | "manager" }) {
  const moves = t.transitions[a.id]?.[actor] ?? [];
  const running = a.status === "DANG_THUC_HIEN";
  return (
    <FormDialog
      label={actor === "employee" ? "Cập nhật tiến độ" : "Cập nhật trạng thái"}
      title={actor === "employee" ? "Cập nhật tiến độ" : `Cập nhật việc của ${a.fullName}`}
      fields={[
        { name: "status", label: "Trạng thái", type: "select", value: "", options: [{ value: "", label: `Giữ nguyên: ${TASK_STATUS[a.status]}` }, ...moves.map((m) => ({ value: m.to, label: TASK_STATUS[m.to]! }))] },
        { name: "percent", label: "Tiến độ (%)", type: "number", value: running ? String(a.percent) : "", when: (v) => (running && !str(v.status)) || str(v.status) === "DANG_THUC_HIEN" },
        { name: "date", label: "Ngày rà soát lại", type: "date", required: true, value: vnDate(), when: (v) => str(v.status) === "TAM_DUNG" },
        { name: "note", label: "Ghi chú", type: "textarea", hint: "Bắt buộc khi báo vướng mắc, tạm dừng hoặc tiếp tục sau vướng mắc." },
      ]}
      done="Đã cập nhật"
      onSubmit={(v) => {
        const status = str(v.status);
        const percent = str(v.percent).trim();
        const body = {
          ...(status ? { status } : {}),
          ...(percent && (status === "DANG_THUC_HIEN" || (running && !status && percent !== String(a.percent))) ? { percent } : {}),
          ...(status === "TAM_DUNG" ? { pauseReviewDate: str(v.date) } : {}),
          note: str(v.note),
        };
        return actor === "employee" ? call("POST", `/me/tasks/${a.id}/progress`, body) : call("POST", `/tasks/${t.id}/progress`, { assignmentId: a.id, ...body });
      }}
    />
  );
}

/** Điểm cộng/trừ gắn với việc cụ thể: máy chủ chặn trừ hai lần cho việc đã nghiệm thu dưới 100%. */
function AdjustDialog({ t, a }: { t: Detail; a: Asg }) {
  return (
    <FormDialog
      label="Đề xuất điểm cộng/trừ"
      icon={<PlusCircle />}
      title={`Đề xuất điểm cộng/trừ cho ${a.fullName}`}
      description="Việc đã nghiệm thu dưới 100% không được trừ thêm điểm vì cùng lỗi."
      fields={[
        { name: "kind", label: "Loại", type: "select", required: true, options: Object.entries(ADJUSTMENT_KIND).map(([value, label]) => ({ value, label })) },
        { name: "amount", label: "Số điểm phần trăm", type: "number", required: true, hint: "Mức gợi ý theo quy chế: 1, 3, 5, 10." },
        { name: "reason", label: "Lý do", type: "textarea", required: true },
      ]}
      submit="Gửi đề xuất"
      done="Đã gửi lãnh đạo duyệt"
      onSubmit={(v) => call("POST", "/adjustments", { employeeId: a.employeeId, performanceMonth: t.performanceMonth, adjustmentKind: str(v.kind), amount: str(v.amount), reason: str(v.reason), sourceRef: `${t.jobCode} – ${t.title}`, sourceAssignmentId: a.id })}
    />
  );
}

/** Chuyển lượt việc cho người khác, giữ nguyên tỷ phần và điểm giao. */
function Reassign({ t, a }: { t: Detail; a: Asg }) {
  const { data } = useApi<Res<typeof listEmployees>>(`/employees${t.calcMode === "KPI7" ? "" : `?departmentId=${t.departmentId}`}`);
  const taken = t.assignments.map((x) => x.employeeId);
  return (
    <FormDialog
      label="Chuyển giao"
      icon={<ArrowLeftRight />}
      title={`Chuyển việc của ${a.fullName}`}
      description={`Điểm giao ${fmt(a.assignedPoints)} chuyển sang người nhận, không phát sinh thêm điểm.`}
      fields={[
        { name: "to", label: "Người nhận", type: "select", required: true, options: (data?.items ?? []).filter((e) => e.employmentStatus === "ACTIVE" && !taken.includes(e.id)).map((e) => ({ value: e.id, label: `${e.fullName} (${e.departmentName})` })) },
        { name: "reason", label: "Lý do", type: "textarea", required: true },
      ]}
      submit="Chuyển giao"
      done="Đã chuyển giao"
      onSubmit={(v) => call("POST", `/tasks/${t.id}/reassign`, { assignmentId: a.id, employeeId: str(v.to), reason: str(v.reason) })}
    />
  );
}

function Reopen({ t, a }: { t: Detail; a: Asg }) {
  const reason = useReasonField({ required: true, label: "Lý do mở lại" });
  return <FormDialog label="Mở lại" icon={<RotateCcw />} title="Mở lại công việc" fields={[reason]} submit="Mở lại" done="Đã mở lại" onSubmit={(v) => call("POST", `/tasks/${t.id}/reopen`, { assignmentId: a.id, reason: str(v.reason) })} />;
}

/** Nghiệm thu 100/70/50/0 và trả lại bổ sung; dùng chung ở chi tiết và hàng chờ. */
export function ReviewActions({ t, a }: { t: { acceptanceRates?: string[]; title: string; criteria?: { text: string; critical: boolean }[] }; a: { id: string; fullName: string; assignedPoints: string } }) {
  const rates = [...(t.acceptanceRates?.length ? t.acceptanceRates : ["1", "0.7", "0.5", "0"])].sort((x, y) => Number(y) - Number(x));
  const criteria = t.criteria ?? [];
  const missed = (v: Values) => criteria.filter((c, i) => c.critical && !list(v.passed).includes(String(i)));
  const HINT: Record<string, string> = { "1": "Đạt đầy đủ yêu cầu", "0.7": "Đạt phần lớn, còn thiếu sót nhỏ", "0.5": "Đạt một phần", "0": "Không đạt" };
  return (
    <>
      <FormDialog
        label="Nghiệm thu"
        icon={<CheckCheck />}
        variant="default"
        title="Nghiệm thu công việc"
        description={`${t.title}. Người thực hiện: ${a.fullName}, điểm được giao ${fmt(a.assignedPoints)}.`}
        fields={[
          ...(criteria.length ? [{ name: "passed", label: "Tiêu chí đã đạt", type: "checks" as const, options: criteria.map((c, i) => ({ value: String(i), label: `${c.text}${c.critical ? " (trọng yếu)" : ""}` })) }] : []),
          { name: "rate", label: "Mức hoàn thành", type: "select", required: true, options: rates.map((r) => ({ value: String(Number(r)), label: `${fmtRate(r)} – ${HINT[String(Number(r))] ?? ""}`.replace(/ – $/, "") })) },
          { name: "comment", label: "Nhận xét", type: "textarea", hint: "Bắt buộc khi nghiệm thu dưới 100%." },
        ]}
        submit="Xác nhận nghiệm thu"
        done="Đã nghiệm thu"
        onSubmit={(v) => call("POST", `/reviews/${a.id}`, { outcome: "ACCEPT", acceptanceRate: str(v.rate), comment: str(v.comment), ...(criteria.length ? { criteriaPassed: criteria.map((_, i) => list(v.passed).includes(String(i))) } : {}) })}
      >
        {(v) => (
          <>
            {str(v.rate) === "1" && missed(v).length > 0 && <Notice tone="bad" className="mb-0">Còn tiêu chí trọng yếu chưa đạt: {missed(v).map((c) => c.text).join("; ")}. Không thể nghiệm thu 100%.</Notice>}
            {str(v.rate) !== "" && <p className="rounded-md bg-muted px-3 py-2">Điểm đạt: <strong>{fmt(Number(a.assignedPoints) * Number(str(v.rate)))}</strong> = {fmt(a.assignedPoints)} × {fmtRate(str(v.rate))}</p>}
          </>
        )}
      </FormDialog>
      <FormDialog
        label="Trả lại bổ sung"
        icon={<RotateCcw />}
        title="Trả lại để bổ sung"
        description="Nhân viên sẽ sửa và gửi lại. Chưa ghi nhận điểm."
        fields={[{ name: "reason", label: "Nội dung cần bổ sung", type: "textarea", required: true }]}
        submit="Trả lại"
        done="Đã trả lại cho nhân viên"
        onSubmit={(v) => call("POST", `/reviews/${a.id}/return`, { reason: str(v.reason) })}
      />
    </>
  );
}

const vnInput = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 16);

function ManagerActions({ t }: { t: Detail }) {
  const open = t.assignments.some((a) => !["DA_NGHIEM_THU", "DA_HUY"].includes(a.status));
  const cancellable = t.assignments.every((a) => !["CHO_NGHIEM_THU", "DA_NGHIEM_THU", "DA_HUY"].includes(a.status));
  const others = useApi<Res<typeof listTasks>>(open && t.priority === "URGENT" ? `/tasks?weekStart=${t.workWeekStart}&pageSize=100` : null);
  const impacted = (others.data?.items ?? []).filter((x) => x.id !== t.id && x.publishState === "PUBLISHED" && !["DA_NGHIEM_THU", "DA_HUY", "CHO_NGHIEM_THU"].includes(x.status));
  return (
    <>
      {open && t.priority === "URGENT" && impacted.length > 0 && (
        <FormDialog
          label="Điều chỉnh việc bị ảnh hưởng"
          icon={<Siren />}
          title="Điều chỉnh việc bị ảnh hưởng"
          description="Giãn hạn các việc khác do ưu tiên việc khẩn này. Hạn cũ, hạn mới và lý do được lưu chung một quyết định."
          fields={[
            { name: "tasks", label: "Các việc được giãn hạn", type: "checks", required: true, options: impacted.map((x) => ({ value: x.id, label: `${x.title} – ${x.assignments.map((a) => a.fullName).join(", ")} (hạn ${fmtDate(x.dueAt)})` })) },
            { name: "dueAt", label: "Hạn mới", type: "datetime-local", required: true, value: vnInput(t.dueAt) },
            { name: "reason", label: "Lý do", type: "textarea", required: true },
          ]}
          submit="Ban hành điều chỉnh"
          done="Đã điều chỉnh và thông báo cho nhân viên"
          onSubmit={(v) => call("POST", `/tasks/${t.id}/impact-decisions`, { reason: str(v.reason), impacts: list(v.tasks).map((taskId) => ({ taskId, dueAt: `${str(v.dueAt)}:00+07:00` })) })}
        />
      )}
      {open && (
        <FormDialog
          label="Đổi ưu tiên"
          icon={<Flag />}
          title="Đổi mức ưu tiên"
          fields={[
            { name: "priority", label: "Mức ưu tiên", type: "select", required: true, value: t.priority, options: Object.entries(PRIORITY).map(([value, label]) => ({ value, label })) },
            { name: "reason", label: "Lý do", type: "textarea", required: true },
          ]}
          done="Đã đổi mức ưu tiên"
          onSubmit={(v) => call("POST", `/tasks/${t.id}/priority`, { priority: str(v.priority), reason: str(v.reason) })}
        />
      )}
      {open && (
        <FormDialog
          label="Đổi hạn"
          icon={<CalendarClock />}
          title="Đổi hạn hoàn thành"
          description="Hạn cũ và lý do được lưu trong nhật ký. Đổi hạn sang tháng khác có thể đổi kỳ ghi điểm."
          fields={[
            { name: "dueAt", label: "Hạn mới", type: "datetime-local", required: true, value: vnInput(t.dueAt) },
            { name: "reason", label: "Lý do", type: "textarea", required: true },
          ]}
          done="Đã đổi hạn"
          onSubmit={(v) => call("POST", `/tasks/${t.id}/deadline`, { dueAt: `${str(v.dueAt)}:00+07:00`, reason: str(v.reason), expectedVersion: t.rowVersion })}
        />
      )}
      {t.calcMode === "KPI7" && (
        <FormDialog
          label="Ghi nhận lỗi"
          icon={<TriangleAlert />}
          title="Ghi nhận lỗi của việc này"
          description="Lỗi được giao khắc phục và dừng tự nghiệm thu của việc. Ghi nhận lỗi không tự trừ điểm."
          fields={[
            { name: "who", label: "Người khắc phục", type: "select", required: true, options: t.assignments.map((a) => ({ value: a.employeeId, label: a.fullName })) },
            { name: "severity", label: "Mức độ", type: "select", required: true, options: Object.entries(SEVERITY).map(([value, label]) => ({ value, label })) },
            { name: "text", label: "Nội dung lỗi", type: "textarea", required: true },
          ]}
          submit="Ghi nhận"
          done="Đã ghi nhận và báo người khắc phục"
          onSubmit={(v) => call("POST", "/quality/findings", { departmentId: t.departmentId, workPackageId: t.id, responsibleId: str(v.who), severity: str(v.severity), description: str(v.text) })}
        />
      )}
      {cancellable && (
        <FormDialog
          label="Hủy việc"
          icon={<XOctagon />}
          title="Hủy công việc"
          description="Dữ liệu vẫn được giữ trong lịch sử."
          fields={[
            { name: "kind", label: "Nguyên nhân", type: "select", required: true, options: Object.entries(CANCEL_KIND).map(([value, label]) => ({ value, label })) },
            { name: "reason", label: "Diễn giải", type: "textarea", required: true },
          ]}
          submit="Hủy việc"
          danger
          done="Đã hủy công việc"
          onSubmit={(v) => call("DELETE", `/tasks/${t.id}`, { kind: str(v.kind), reason: str(v.reason) })}
        >
          {(v) => str(v.kind) && <Notice tone="wait" className="mb-0">{str(v.kind) === "EMPLOYEE_FAULT" ? "Điểm giao vẫn tính vào tổng điểm giao của nhân viên, điểm đạt là 0." : "Hệ thống tạo ngoại lệ để lãnh đạo xác nhận. Ngoại lệ chưa quyết định sẽ chặn khóa KPI tháng."}</Notice>}
        </FormDialog>
      )}
    </>
  );
}

function DraftActions({ t }: { t: Detail }) {
  const router = useRouter();
  return (
    <>
      <Button asChild size="sm"><Link href={`/tasks/new?edit=${t.id}`}><Pencil /> Sửa bản nháp</Link></Button>
      <FormDialog label="Bỏ bản nháp" icon={<Trash2 />} title="Bỏ bản nháp này?" description="Việc chưa giao cho ai và chưa phát sinh điểm nên sẽ được xóa khỏi kế hoạch." submit="Bỏ bản nháp" danger done="Đã bỏ bản nháp" onSubmit={() => call("DELETE", `/tasks/${t.id}/draft`)} after={() => router.push(t.workPlanId ? `/work-plans/${t.workPlanId}` : "/work-plans")} />
    </>
  );
}

export const NoTasks = ({ className }: { className?: string }) => <div className={cn(className)}><Empty title="Không có công việc phù hợp">Thử đổi tháng hoặc bỏ bớt bộ lọc.</Empty></div>;
