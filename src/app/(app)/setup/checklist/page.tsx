"use client";
import { CheckCircle2, CircleAlert, CircleDashed, Gavel, Pencil } from "lucide-react";
import Link from "next/link";
import type { Field } from "@/components/app/fields";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe, useReasonField } from "@/components/app/session";
import { Tag } from "@/components/app/status";
import { vnMonth } from "@/domain/time";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDate, fmtMonth } from "@/lib/labels";
import type { checklist } from "@/server/services/overview";

type Data = Res<typeof checklist>;
type Setting = Data["settings"][number];
const RULE: Record<string, string> = { END_DATE: "Tháng của ngày kết thúc", START_DATE: "Tháng của ngày bắt đầu" };
const display = (s: Setting, v: Setting["value"]) =>
  v === null ? "Chưa quyết định" : typeof v === "boolean" ? (v ? "Cho phép" : "Không cho phép") : s.key === "pilot_start_month" ? `Tháng ${fmtMonth(String(v))}` : s.key === "performance_month_rule" ? RULE[String(v)] : s.key.endsWith("_days") ? `${v} ngày` : String(v);

export default function Checklist() {
  const res = useApi<Data>("/setup/checklist");
  return (
    <>
      <PageHeader title="Điều kiện vận hành" description="Các việc cần hoàn tất và các quyết định thuộc thẩm quyền công ty trước khi khóa KPI chính thức." />
      <Load res={res}>
        {(d) => {
          const left = d.items.filter((i) => i.blocking && !i.done).length;
          return (
            <>
              <Notice tone={left ? "wait" : "good"} title={left ? `Còn ${left} điều kiện bắt buộc trước khi khóa KPI tháng ${fmtMonth(d.month)}` : "Đã đủ các điều kiện bắt buộc"} />
              <Section title="Danh sách kiểm tra" flush>
                <ul className="divide-y">
                  {d.items.map((i) => (
                    <li key={i.title} className="flex gap-3 px-4 py-3">
                      {i.done ? <CheckCircle2 aria-label="Đã xong" className="mt-0.5 size-5 shrink-0 text-[var(--tone-good-fg)]" /> : i.blocking ? <CircleAlert aria-label="Bắt buộc, chưa xong" className="mt-0.5 size-5 shrink-0 text-[var(--tone-bad-fg)]" /> : <CircleDashed aria-label="Chưa xong" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{i.link ? <Link href={i.link} className="text-primary hover:underline">{i.title}</Link> : i.title}</p>
                        <p className="text-muted-foreground">{i.detail}</p>
                      </div>
                      <span className="shrink-0">{i.done ? <Tag tone="good">Đã xong</Tag> : i.blocking ? <Tag tone="bad">Bắt buộc</Tag> : <Tag>Không chặn khóa</Tag>}</span>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section title="Quyết định của công ty" description="Giá trị đề xuất chỉ có hiệu lực sau khi được phê duyệt." flush>
                <ul className="divide-y">{d.settings.map((s) => <SettingRow key={s.key} s={s} />)}</ul>
              </Section>
            </>
          );
        }}
      </Load>
    </>
  );
}

function SettingRow({ s }: { s: Setting }) {
  const reason = useReasonField({ hint: "Bắt buộc khi từ chối." });
  const me = useMe();
  const numeric = /_(days|hours|minutes)$/.test(s.key);
  const now = s.pendingValue ?? s.value;
  const base: Field = { name: "value", label: s.label, required: true, value: now === null ? "" : String(now) };
  const field: Field =
    s.key === "performance_month_rule" ? { ...base, type: "select", options: Object.entries(RULE).map(([value, label]) => ({ value, label })) }
    : s.key.endsWith("_enabled") ? { ...base, type: "select", options: [{ value: "true", label: "Cho phép" }, { value: "false", label: "Không cho phép" }] }
    : s.key === "pilot_start_month" ? { ...base, placeholder: vnMonth(), hint: "Dạng YYYY-MM" }
    : numeric ? { ...base, type: "number" }
    : base;
  const parse = (x: string) => (s.key.endsWith("_enabled") ? x === "true" : numeric ? Number(x) : x.trim());
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-medium">{s.label}{s.requiredForLock && <span className="font-normal text-muted-foreground"> (bắt buộc{s.decision !== "—" ? `, ${s.decision}` : ""})</span>}</p>
        <p className="text-muted-foreground">{s.help}</p>
        <p className="mt-1">Đang áp dụng: <strong>{display(s, s.value)}</strong>{s.approvedBy && <span className="text-muted-foreground"> ({s.approvedBy}, {fmtDate(s.approvedAt)})</span>}</p>
        {s.pendingValue !== null && <p className="mt-1"><Tag tone="wait">Đề xuất: {display(s, s.pendingValue)}</Tag></p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <FormDialog label="Đề xuất" icon={<Pencil />} title={s.label} description={s.help} fields={[field]} submit="Lưu đề xuất" done="Đã lưu đề xuất, chờ phê duyệt" onSubmit={(v) => call("PUT", `/admin/settings/${s.key}`, { value: parse(str(v.value)) })} />
        {me.can.approve && s.pendingValue !== null && <FormDialog label="Quyết định" icon={<Gavel />} variant="default" title={`Quyết định: ${s.label}`} description={`Giá trị đề xuất: ${display(s, s.pendingValue)}`} fields={[{ name: "ok", label: "Quyết định", type: "select", required: true, options: [{ value: "1", label: "Phê duyệt" }, { value: "0", label: "Từ chối" }] }, reason]} submit="Xác nhận" done="Đã quyết định" onSubmit={(v) => call("POST", `/admin/settings/${s.key}/decide`, { approve: str(v.ok) === "1", reason: str(v.reason) })} />}
      </div>
    </li>
  );
}
