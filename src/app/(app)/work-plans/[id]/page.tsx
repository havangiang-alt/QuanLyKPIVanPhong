"use client";
import { Copy, Pencil, Plus, Repeat2, SendHorizonal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use } from "react";
import { reportCreated } from "@/components/app/created";
import { DeletePlan } from "@/components/app/delete-plan";
import { weekOptions } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Empty, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { OverdueTag, Tag, TaskTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { addDays, vnDate } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate, fmtDateTime, fmtMonth } from "@/lib/labels";
import type { generateFromTemplates } from "@/server/services/recurring";
import type { clonePlan, getPlan } from "@/server/services/tasks";

type Plan = Res<typeof getPlan>;
const DAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "CN"];

export default function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const res = useApi<Plan>(`/work-plans/${use(params).id}`);
  return <Load res={res}>{(p) => <Body p={p} />}</Load>;
}

function Body({ p }: { p: Plan }) {
  const router = useRouter();
  const draft = p.status === "DRAFT";
  const live = p.tasks.filter((t) => t.status !== "DA_HUY");
  const points = (id: string) => live.reduce((s, t) => s + Number(t.assignments.find((a) => a.employeeId === id)?.assignedPoints ?? 0), 0);
  const noTarget = p.staff.filter((s) => p.months.some((m) => !s.targets.some((t) => t.month === m)));
  const idle = p.staff.filter((s) => !points(s.id));
  const dayOf = (t: Plan["tasks"][number]) => Math.max(0, Math.min(6, Math.round((Date.parse(vnDate(new Date(t.dueAt))) - Date.parse(p.weekStart)) / 86400_000)));
  return (
    <>
      <PageHeader
        back={{ href: "/work-plans", label: "Kế hoạch tuần" }}
        title={`${p.weekLabel} – ${p.departmentName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {fmtDate(p.weekStart)} – {fmtDate(p.weekEnd)} {draft ? <Tag tone="wait" icon={Pencil}>Nháp</Tag> : <Tag tone="good" icon={SendHorizonal}>Đã công bố {fmtDateTime(p.publishedAt)}</Tag>}
          </span>
        }
      >
        {draft && !p.tasks.length && <DeletePlan id={p.id} label={`${p.weekLabel} – ${p.departmentName}`} after={() => router.push("/work-plans")} />}
        <FormDialog label="Ghi chú" icon={<Pencil />} title="Ghi chú kế hoạch" fields={[{ name: "note", label: "Ghi chú", type: "textarea", value: p.note ?? "" }]} onSubmit={(v) => call("PATCH", `/work-plans/${p.id}`, { note: str(v.note) })} />
        <FormDialog
          label="Sao chép sang tuần khác"
          icon={<Copy />}
          title="Sao chép kế hoạch"
          description="Chỉ sao chép nội dung giao việc, không sao chép kết quả, minh chứng hay điểm."
          fields={[{ name: "week", label: "Tuần đích", type: "select", required: true, value: addDays(p.weekStart, 7), options: weekOptions(1, 8).filter((o) => o.value !== p.weekStart) }]}
          submit="Sao chép"
          done={null}
          onSubmit={(v) => call("POST", `/work-plans/${p.id}/clone`, { weekStart: str(v.week) })}
          after={(r) => {
            const c = r as Res<typeof clonePlan>;
            reportCreated(c);
            router.push(`/work-plans/${c.id}`);
          }}
        />
        {draft && (
          <FormDialog
            label="Thêm việc định kỳ"
            icon={<Repeat2 />}
            title="Thêm việc từ mẫu định kỳ"
            description="Tạo việc nháp từ các mẫu đang dùng của bộ phận. Việc đã có sẽ không bị tạo trùng."
            submit="Thêm vào kế hoạch"
            done={null}
            onSubmit={() => call("POST", "/work-templates/generate", { departmentId: p.departmentId, weekStart: p.weekStart })}
            after={(r) => reportCreated(r as Res<typeof generateFromTemplates>)}
          />
        )}
        <Button asChild size="sm" variant="outline">
          <Link href={`/tasks/new${qs({ dept: p.departmentId, week: p.weekStart })}`}><Plus /> {draft ? "Thêm việc" : "Giao việc phát sinh"}</Link>
        </Button>
        {draft && live.length > 0 && (
          <FormDialog
            label="Công bố kế hoạch"
            icon={<SendHorizonal />}
            variant="default"
            title="Công bố kế hoạch tuần"
            description={`${live.length} việc sẽ được giao và thông báo tới nhân viên. Sau khi công bố chỉ có thể đổi hạn, hủy hoặc giao việc phát sinh.`}
            submit="Công bố"
            done="Đã công bố kế hoạch"
            onSubmit={() => call("POST", `/work-plans/${p.id}/publish`)}
          >
            {() => noTarget.length > 0 && <Notice tone="wait" className="mb-0">Chưa có điểm tối thiểu được duyệt: {noTarget.map((s) => s.fullName).join(", ")}. Vẫn giao được việc nhưng chưa tính được KPI.</Notice>}
          </FormDialog>
        )}
      </PageHeader>
      {p.note && <Notice>{p.note}</Notice>}
      {noTarget.length > 0 && (
        <Notice tone="wait" title="Thiếu điểm KPI tối thiểu">
          {noTarget.map((s) => s.fullName).join(", ")} chưa có điểm tối thiểu được duyệt cho tháng {p.months.map(fmtMonth).join(", ")}.{" "}
          <Link className="underline" href={`/admin/kpi-targets${qs({ month: p.months[0], dept: p.departmentId })}`}>Đề xuất điểm tối thiểu</Link>
        </Notice>
      )}
      {idle.length > 0 && live.length > 0 && <Notice>Chưa có việc trong tuần: {idle.map((s) => s.fullName).join(", ")}.</Notice>}
      <Section title="Phân công theo người và ngày đến hạn" flush>
        {!live.length ? (
          <Empty title="Kế hoạch chưa có việc">Thêm việc mới hoặc dùng mẫu việc định kỳ.</Empty>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[62rem] table-fixed border-collapse text-left">
                <caption className="sr-only">Phân công tuần theo người và ngày đến hạn</caption>
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="w-44 px-3 py-2 font-medium">Nhân viên</th>
                    {DAYS.map((d, i) => (
                      <th key={d} className="px-2 py-2 font-medium">{d} <span className="font-normal">{fmtDate(addDays(p.weekStart, i)).slice(0, 5)}</span></th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {p.staff.map((s) => (
                    <tr key={s.id} className="align-top">
                      <th scope="row" className="px-3 py-2.5 font-normal">
                        <span className="font-medium">{s.fullName}</span>
                        <span className="block text-xs text-muted-foreground">{s.jobTitle}</span>
                        <span className="mt-1 block text-xs">Tuần này: <strong>{fmt(points(s.id))}</strong> điểm</span>
                        {p.months.map((m) => {
                          const t = s.targets.find((x) => x.month === m);
                          return <span key={m} className="block text-xs text-muted-foreground">Tối thiểu {fmtMonth(m)}: {t ? fmt(t.monthlyPoints) : "chưa duyệt"}</span>;
                        })}
                      </th>
                      {DAYS.map((d, i) => (
                        <td key={d} className="space-y-1.5 px-1.5 py-2">
                          {live
                            .filter((t) => dayOf(t) === i && t.assignments.some((a) => a.employeeId === s.id))
                            .map((t) => {
                              const a = t.assignments.find((x) => x.employeeId === s.id)!;
                              return (
                                <Link key={t.id} href={`/tasks/${t.id}`} className="block rounded border px-2 py-1.5 text-xs hover:border-ring hover:bg-accent/40">
                                  <span className="line-clamp-3 font-medium">{t.title}</span>
                                  <span className="block text-muted-foreground">{t.jobCode}{t.scopeKey ? ` · ${t.scopeKey}` : ""} · {fmt(a.assignedPoints)} điểm</span>
                                  {!draft && <TaskTag value={a.status} className="mt-1 max-w-full px-1 text-[11px]" />}
                                  {t.isOverdue && !["CHO_NGHIEM_THU", "DA_NGHIEM_THU"].includes(a.status) && <span className="mt-1 block"><OverdueTag /></span>}
                                </Link>
                              );
                            })}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y md:hidden">
              {p.staff
                .filter((s) => points(s.id))
                .map((s) => (
                  <li key={s.id} className="px-4 py-3">
                    <p className="font-medium">{s.fullName} <span className="font-normal text-muted-foreground">· {fmt(points(s.id))} điểm</span></p>
                    <ul className="mt-2 space-y-2">
                      {live
                        .filter((t) => t.assignments.some((a) => a.employeeId === s.id))
                        .map((t) => (
                          <li key={t.id}>
                            <Link href={`/tasks/${t.id}`} className="block rounded border px-3 py-2">
                              <span className="block">{t.title}</span>
                              <span className="block text-xs text-muted-foreground">{t.jobCode} · hạn {fmtDateTime(t.dueAt)}</span>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}
