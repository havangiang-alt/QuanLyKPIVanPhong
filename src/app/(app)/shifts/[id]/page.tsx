"use client";
import { AlertTriangle, ArrowLeftRight, Check, HandMetal, NotebookPen, XOctagon } from "lucide-react";
import { use } from "react";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Facts, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { SeverityTag, Tag } from "@/components/app/status";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime, SEVERITY } from "@/lib/labels";
import type { listEmployees } from "@/server/services/org";
import type { getShift } from "@/server/services/shifts";

type Shift = Res<typeof getShift>;
const vnInput = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);

export default function ShiftPage({ params }: { params: Promise<{ id: string }> }) {
  const res = useApi<Shift>(`/shifts/${use(params).id}`);
  return <Load res={res}>{(s) => <Body s={s} />}</Load>;
}

function Body({ s }: { s: Shift }) {
  const active = s.status === "PLANNED";
  const started = new Date(s.startAt) <= new Date();
  const out = s.handovers.find((h) => h.fromShiftId === s.id);
  const incoming = s.handovers.find((h) => h.toShiftId === s.id);
  const staff = useApi<Res<typeof listEmployees>>(s.canPlan ? `/employees${qs({ departmentId: s.departmentId, status: "ACTIVE" })}` : null);
  return (
    <>
      <PageHeader back={{ href: "/shifts", label: "Lịch ca" }} title={`${s.name}: ${s.fullName}`} description={`${fmtDateTime(s.startAt)} đến ${fmtDateTime(s.endAt)}, ${s.site}`}>
        {s.canPlan && active && !s.handovers.length && (
          <>
            <FormDialog
              label="Đổi ca"
              icon={<ArrowLeftRight />}
              title="Đổi người hoặc giờ trực"
              description="Phân công cũ và lý do được giữ lại. Cả người cũ và người mới đều nhận thông báo."
              fields={[
                { name: "who", label: "Người trực", type: "select", required: true, value: s.employeeId, options: (staff.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })) },
                { name: "start", label: "Bắt đầu", type: "datetime-local", required: true, value: vnInput(s.startAt) },
                { name: "end", label: "Kết thúc", type: "datetime-local", required: true, value: vnInput(s.endAt) },
                { name: "reason", label: "Lý do", type: "textarea", required: true },
              ]}
              done="Đã đổi ca"
              onSubmit={(v) => call("POST", `/shifts/${s.id}/change`, { employeeId: str(v.who), startAt: `${str(v.start)}:00+07:00`, endAt: `${str(v.end)}:00+07:00`, reason: str(v.reason), expectedVersion: s.rowVersion })}
            />
            <FormDialog label="Hủy ca" icon={<XOctagon />} title="Hủy ca trực này?" fields={[{ name: "reason", label: "Lý do", type: "textarea", required: true }]} submit="Hủy ca" danger done="Đã hủy ca" onSubmit={(v) => call("POST", `/shifts/${s.id}/change`, { cancel: true, reason: str(v.reason), expectedVersion: s.rowVersion })} />
          </>
        )}
        {(s.isMine || s.canPlan) && active && (
          <FormDialog
            label="Ghi nhật ký, sự cố"
            icon={<NotebookPen />}
            title="Ghi nhật ký ca"
            fields={[
              { name: "kind", label: "Loại", type: "select", required: true, value: "NOTE", options: [{ value: "NOTE", label: "Ghi chép thường" }, { value: "INCIDENT", label: "Sự cố" }] },
              { name: "severity", label: "Mức độ", type: "select", required: true, options: Object.entries(SEVERITY).map(([value, label]) => ({ value, label })), when: (v) => str(v.kind) === "INCIDENT" },
              { name: "content", label: "Nội dung", type: "textarea", rows: 4, required: true },
            ]}
            submit="Ghi nhận"
            done="Đã ghi nhận"
            onSubmit={(v) => call("POST", `/shifts/${s.id}/logs`, { kind: str(v.kind), severity: str(v.severity) || null, content: str(v.content) })}
          />
        )}
      </PageHeader>
      {!active && <Notice tone="wait">Ca này đã hủy.</Notice>}

      {incoming && s.isMine && !incoming.incomingAt && (
        <Section title="Nhận bàn giao">
          <p className="mb-3">{incoming.outgoingName} đã bàn giao lúc {fmtDateTime(incoming.outgoingAt)}. Kiểm tra thực tế trước khi xác nhận.</p>
          <HandoverItems h={incoming} />
          <div className="mt-4 flex flex-wrap gap-2">
            <FormDialog label="Xác nhận nhận ca" icon={<Check />} variant="default" size="default" title="Xác nhận nhận ca" description="Sau khi xác nhận, anh/chị chịu trách nhiệm khu vực trong ca này. Xác nhận không sửa lại được." fields={[{ name: "note", label: "Ghi chú", type: "textarea" }]} submit="Xác nhận" done="Đã nhận ca" onSubmit={(v) => call("POST", `/handovers/${incoming.id}/receive`, { agree: true, note: str(v.note) })} />
            <FormDialog label="Không đồng ý hiện trạng" icon={<AlertTriangle />} size="default" title="Không đồng ý hiện trạng bàn giao" description="Trưởng phòng sẽ nhận thông báo khẩn để xử lý." fields={[{ name: "note", label: "Điểm chưa đồng ý", type: "textarea", required: true }]} submit="Gửi trưởng phòng" done="Đã chuyển trưởng phòng" onSubmit={(v) => call("POST", `/handovers/${incoming.id}/receive`, { agree: false, note: str(v.note) })} />
          </div>
        </Section>
      )}

      {s.isMine && active && !out && (
        <Section title="Bàn giao cho ca sau">
          {!started ? <p className="text-muted-foreground">Bàn giao được khi ca đã bắt đầu.</p> : !s.nextShifts.length ? <p className="text-muted-foreground">Chưa có ca sau để bàn giao. Liên hệ trưởng phòng xếp ca.</p> : (
            <FormDialog
              label="Bàn giao ca"
              icon={<HandMetal />}
              variant="default"
              size="default"
              title="Bàn giao ca"
              description="Bàn giao chỉ hoàn tất khi người ca sau tự xác nhận."
              fields={[
                { name: "to", label: "Bàn giao cho", type: "select", required: true, value: s.nextShifts[0]?.id ?? "", options: s.nextShifts.map((n) => ({ value: n.id, label: `${n.fullName}, ${n.name} (${fmtDateTime(n.startAt)})` })) },
                ...(s.checklist.length ? [{ name: "ok", label: "Các mục đạt", type: "checks" as const, options: s.checklist.map((t) => ({ value: t, label: t })) }] : []),
                { name: "ex", label: "Ngoại lệ cần lưu ý", type: "textarea", hint: "Bắt buộc khi có mục không đạt." },
              ]}
              submit="Ký bàn giao"
              done="Đã bàn giao, chờ người ca sau xác nhận"
              onSubmit={(v) => call("POST", `/shifts/${s.id}/handover`, { toShiftId: str(v.to), checklist: s.checklist.map((text) => ({ text, ok: list(v.ok).includes(text) })), exceptions: str(v.ex) })}
            >
              {(v) => s.checklist.some((t) => !list(v.ok).includes(t)) && <Notice tone="wait" className="mb-0">Chưa đạt: {s.checklist.filter((t) => !list(v.ok).includes(t)).join("; ")}</Notice>}
            </FormDialog>
          )}
        </Section>
      )}

      {[out, incoming?.incomingAt || !s.isMine ? incoming : undefined].filter((h) => !!h).map((h) => (
        <Section
          key={h.id}
          title={h.fromShiftId === s.id ? "Biên bản giao ca" : "Biên bản nhận ca"}
          actions={h.incomingAt ? h.disputed ? <Tag tone="bad">Người nhận không đồng ý</Tag> : <Tag tone="good">Đủ hai bên xác nhận</Tag> : <Tag tone="wait">Chờ người nhận xác nhận</Tag>}
        >
          <Facts items={[["Người giao", `${h.outgoingName}, ${fmtDateTime(h.outgoingAt)}`], ["Người nhận", h.incomingAt ? `${h.incomingName}, ${fmtDateTime(h.incomingAt)}` : "Chưa xác nhận"], ["Ghi chú của người nhận", h.incomingNote], ["Xử lý của trưởng phòng", h.resolvedAt ? `${h.resolution} (${h.resolvedByName}, ${fmtDateTime(h.resolvedAt)})` : null]]} />
          <div className="mt-4"><HandoverItems h={h} /></div>
          {s.canPlan && !h.resolvedAt && (h.disputed || h.exceptions) && <div className="mt-4"><FormDialog label="Xử lý ngoại lệ" variant="default" title="Xử lý ngoại lệ bàn giao" fields={[{ name: "text", label: "Kết quả xử lý", type: "textarea", required: true }]} submit="Lưu kết quả" done="Đã lưu kết quả xử lý" onSubmit={(v) => call("POST", `/handovers/${h.id}/resolve`, { resolution: str(v.text) })} /></div>}
        </Section>
      ))}

      {s.logs.length > 0 && (
        <Section title="Nhật ký ca" flush>
          <ul className="divide-y">
            {s.logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  {l.kind === "INCIDENT" && <p className="mb-1 flex flex-wrap gap-1"><Tag tone="bad">Sự cố</Tag><SeverityTag value={l.severity!} />{l.resolvedAt ? <Tag tone="good">Đã xử lý</Tag> : <Tag tone="wait">Chưa xử lý xong</Tag>}</p>}
                  <p className="whitespace-pre-line">{l.content}</p>
                  {l.resolution && <p className="text-muted-foreground">Xử lý: {l.resolution}</p>}
                  <p className="text-xs text-muted-foreground">{l.createdByName}, {fmtDateTime(l.createdAt)}</p>
                </div>
                {s.canPlan && l.kind === "INCIDENT" && !l.resolvedAt && <FormDialog label="Đóng sự cố" title="Kết quả xử lý sự cố" fields={[{ name: "text", label: "Kết quả xử lý", type: "textarea", required: true }]} submit="Đóng sự cố" done="Đã đóng sự cố" onSubmit={(v) => call("POST", `/shift-logs/${l.id}/resolve`, { resolution: str(v.text) })} />}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {s.changes.length > 0 && (
        <Section title="Các lần đổi ca">
          <ul className="space-y-2">{s.changes.map((c) => <li key={c.id} className="border-l-2 pl-3"><p>{c.reason}</p><p className="text-xs text-muted-foreground">{c.changedByName}, {fmtDateTime(c.createdAt)}</p></li>)}</ul>
        </Section>
      )}
    </>
  );
}

const HandoverItems = ({ h }: { h: Shift["handovers"][number] }) => (
  <>
    <ul className="space-y-1.5">{h.checklist.map((c) => <li key={c.text} className="flex flex-wrap items-center gap-2"><Tag tone={c.ok ? "good" : "bad"}>{c.ok ? "Đạt" : "Không đạt"}</Tag>{c.text}</li>)}</ul>
    {h.exceptions && <Notice tone="wait" title="Ngoại lệ khi bàn giao" className="mt-3 mb-0">{h.exceptions}</Notice>}
  </>
);
