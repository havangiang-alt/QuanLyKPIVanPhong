"use client";
import { Archive, CalendarPlus, Copy, Pencil, Plus, Send } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { reportCreated } from "@/components/app/created";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, MonthPick, thisWeek, useFilters, WeekPick, weekOptions, weekText } from "@/components/app/filters";
import { FormDialog, list, str, type Values } from "@/components/app/form-dialog";
import type { Field } from "@/components/app/fields";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { Tag } from "@/components/app/status";
import { addDays, vnMonth } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtRate } from "@/lib/labels";
import type { listCatalog } from "@/server/services/catalog";
import type { generateWeek, publishWeek, recurringBoard, weekPlans } from "@/server/services/recurring";

const WEEKDAYS = ["", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const days = WEEKDAYS.slice(1).map((label, i) => ({ value: String(i + 1), label }));
const RECUR: Record<string, string> = { WEEKLY: "Hằng tuần", BIWEEKLY: "2 tuần/lần", MONTHLY: "Hằng tháng (tuần đầu)" };
const recurOpts = Object.entries(RECUR).map(([value, label]) => ({ value, label }));
const scales = ["1", "1.5", "2"].map((v) => ({ value: v, label: `Q = ${v.replace(".", ",")}` }));

type Board = Res<typeof recurringBoard>;
type Person = Board["people"][number];
type Tpl = Person["templates"][number];

/** "60, 40" theo thứ tự người tham gia → tỷ phần; để trống = chia đều */
function sharesFrom(v: Values, who: string[]) {
  const raw = str(v.shares).trim();
  if (!raw || who.length < 2) return null;
  const parts = raw.split(/[,;\s]+/).filter(Boolean).map((x) => Number(x.replace(",", ".")));
  if (parts.length !== who.length || parts.some((x) => !Number.isFinite(x) || x <= 0)) throw new Error(`Cần nhập ${who.length} tỷ lệ dương, cách nhau bởi dấu phẩy.`);
  if (Math.abs(parts.reduce((a, b) => a + b, 0) - 100) > 1e-9) throw new Error("Tổng tỷ lệ chia điểm phải bằng 100%.");
  return Object.fromEntries(who.map((id, i) => [id, String(parts[i]! / 100)]));
}

function body(v: Values) {
  const who = list(v.who);
  return {
    title: str(v.title),
    expectedOutput: str(v.output),
    checklist: str(v.checklist).split("\n").map((x) => x.trim()).filter(Boolean),
    scopeKey: str(v.scope),
    startWeekday: str(v.start),
    dueWeekday: str(v.due),
    recurrence: str(v.recur),
    anchorWeek: str(v.recur) === "BIWEEKLY" ? str(v.anchor) : null,
    scaleFactor: str(v.scale) || "1",
    scaleReason: str(v.scale) && str(v.scale) !== "1" ? str(v.scaleReason) : null,
    evidenceRequired: v.evidence === true,
    assigneeIds: who,
    shares: sharesFrom(v, who),
  };
}

function fields(t: Partial<Tpl> & { title: string; expectedOutput: string }, staff: { id: string; fullName: string }[], first: string): Field[] {
  const order = t.assigneeIds ?? [first];
  const pct = t.shares ? order.map((id) => String(Number(t.shares![id] ?? 0) * 100)).join(", ") : "";
  return [
    { name: "title", label: "Tên việc", required: true, value: t.title, wide: true },
    { name: "output", label: "Kết quả cần bàn giao", type: "textarea", required: true, value: t.expectedOutput },
    { name: "checklist", label: "Tiêu chí nghiệm thu (mỗi dòng một tiêu chí)", type: "textarea", value: (t.checklist ?? []).join("\n") },
    { name: "recur", label: "Lặp lại", type: "select", required: true, value: t.recurrence ?? "WEEKLY", options: recurOpts },
    { name: "anchor", label: "Tuần bắt đầu chu kỳ", type: "select", required: true, value: t.anchorWeek ?? addDays(thisWeek(), 7), options: weekOptions(4, 8), when: (v) => v.recur === "BIWEEKLY", hint: "Việc được tạo ở tuần này rồi cứ cách 1 tuần." },
    { name: "start", label: "Bắt đầu", type: "select", required: true, value: String(t.startWeekday ?? 1), options: days },
    { name: "due", label: "Đến hạn", type: "select", required: true, value: String(t.dueWeekday ?? 5), options: days },
    { name: "scale", label: "Hệ số quy mô Q", type: "select", required: true, value: t.scaleFactor ? String(Number(t.scaleFactor)) : "1", options: scales },
    { name: "scaleReason", label: "Lý do hệ số Q", required: true, value: t.scaleReason ?? "", when: (v) => !!v.scale && v.scale !== "1" },
    { name: "scope", label: "Ca / khu vực / phạm vi", value: t.scopeKey ?? "" },
    { name: "evidence", label: "Bắt buộc có tệp minh chứng", type: "checkbox", value: t.evidenceRequired ?? false },
    { name: "who", label: "Người thực hiện", type: "checks", required: true, value: order, options: staff.map((e) => ({ value: e.id, label: e.fullName })), hint: "Chọn nhiều người = một việc chung, điểm của việc được chia cho những người tham gia." },
    { name: "shares", label: "Tỷ lệ chia điểm (%)", value: pct, placeholder: "Để trống = chia đều", when: (v) => list(v.who).length > 1, hint: "Nhập theo đúng thứ tự người ở dòng dưới, ví dụ 60, 40. Tổng phải bằng 100." },
  ];
}

function whoPreview(staff: { id: string; fullName: string }[]) {
  return function WhoOrder(v: Values) {
    return list(v.who).length > 1 ? <p className="text-xs text-muted-foreground">Thứ tự chia điểm: {list(v.who).map((id) => staff.find((e) => e.id === id)?.fullName ?? "?").join(" · ")}</p> : null;
  };
}

const warn = (r: unknown) => {
  for (const p of (r as { problems?: string[] }).problems ?? []) toast.warning(`Lưu ý: ${p}`, { duration: 15_000 });
};

export default function RecurringPage() {
  const [f, set] = useFilters({ dept: "", month: vnMonth(), week: addDays(thisWeek(), 7) });
  const res = useApi<Board>(`/work-templates${qs({ departmentId: f.dept, month: f.month })}`);
  const canPlan = res.data?.canPlan ?? false;
  const week = useApi<Res<typeof weekPlans>>(canPlan ? `/work-plans/week${qs({ weekStart: f.week })}` : null);
  const jobs = useApi<Res<typeof listCatalog>>(canPlan ? `/catalog${qs({ status: "APPROVED", month: f.month })}` : null);
  return (
    <>
      <PageHeader
        title="Lịch việc lặp lại"
        description="Cấu hình một lần việc lặp lại của từng người. Sáng thứ Bảy hệ thống tạo việc nháp tuần sau; Trưởng phòng xem lại, thêm/bớt rồi bấm “Giao việc tuần”. Việc nháp nhân viên chưa thấy và chưa tính điểm."
      />
      {canPlan && (
        <Section
          title="Giao việc tuần"
          description="Tình trạng kế hoạch của các nhóm trong tuần đã chọn. Bấm tên nhóm để thêm việc phát sinh hoặc bỏ bớt việc nháp."
          actions={
            <div className="flex flex-wrap gap-2">
              <FormDialog
                label="Tạo việc nháp"
                icon={<CalendarPlus />}
                title={`Tạo việc nháp ${weekText(f.week)}?`}
                description="Tạo việc từ lịch lặp lại cho mọi nhóm anh/chị phụ trách. Chạy lại không tạo trùng; người nghỉ, mã chưa duyệt sẽ được bỏ qua kèm lý do."
                submit="Tạo việc nháp"
                done={null}
                onSubmit={() => call("POST", "/work-templates/generate-all", { weekStart: f.week })}
                after={(r) => {
                  const g = r as Res<typeof generateWeek>;
                  reportCreated({ created: g.results.reduce((n, x) => n + x.created, 0), alreadyExists: g.results.reduce((n, x) => n + x.alreadyExists, 0), skipped: g.results.flatMap((x) => [...x.skipped, ...(x.error ? [{ title: x.department, reason: x.error }] : [])]) });
                }}
              />
              <FormDialog
                label="Giao việc tuần"
                icon={<Send />}
                variant="default"
                title={`Giao việc ${weekText(f.week)} cho mọi nhóm?`}
                description="Công bố toàn bộ việc nháp của tuần. Sau khi giao, nhân viên nhận thông báo và thấy việc trong “Công việc tuần”."
                submit="Giao việc"
                done={null}
                onSubmit={() => call("POST", "/work-plans/week", { weekStart: f.week })}
                after={(r) => {
                  const p = r as Res<typeof publishWeek>;
                  toast.success(`Đã giao ${p.results.reduce((n, x) => n + x.published, 0)} việc`);
                  for (const x of p.results.filter((x) => x.error)) toast.warning(`${x.department}: ${x.error}`, { duration: 15_000 });
                }}
              />
            </div>
          }
        >
          <FilterBar>
            <WeekPick value={f.week} onChange={(w) => set({ week: w })} />
          </FilterBar>
          <Load res={week}>
            {(w) => (
              <DataTable
                rows={w.groups.filter((g) => g.canPlan)}
                rowKey={(g) => g.departmentId}
                empty="Không có nhóm"
                cols={[
                  { key: "d", header: "Nhóm", mobile: "title", cell: (g) => (g.planId ? <Link className="font-medium underline-offset-4 hover:underline" href={`/work-plans/${g.planId}`}>{g.department}</Link> : <span className="font-medium">{g.department}</span>) },
                  { key: "s", header: "Tình trạng", cell: (g) => (!g.planId ? <Tag>Chưa có kế hoạch</Tag> : g.drafts ? <Tag tone="wait">{g.drafts} việc nháp chờ giao</Tag> : g.published ? <Tag tone="good">Đã giao</Tag> : <Tag>Chưa có việc</Tag>) },
                  { key: "p", header: "Đã giao", num: true, cell: (g) => g.published },
                ]}
              />
            )}
          </Load>
        </Section>
      )}
      <FilterBar>
        <DeptPick value={f.dept} onChange={(d) => set({ dept: d })} all="Tất cả" />
        <MonthPick value={f.month} onChange={(m) => set({ month: m })} label="Tính điểm dự kiến cho tháng" />
      </FilterBar>
      <Load res={res}>
        {(b) => {
          const groups = b.departments.filter((d) => b.people.some((p) => p.departmentId === d.id));
          if (!groups.length) return <Notice>Chưa có nhân viên trong phạm vi được xem.</Notice>;
          return (
            <>
              {groups.map((d) => {
                const staff = b.people.filter((p) => p.departmentId === d.id);
                const usable = (jobs.data?.items ?? []).filter((j) => j.officialEnabled && j.departmentId === d.id);
                return (
                  <div key={d.id} className="mb-6">
                    <h2 className="mb-2 text-lg font-semibold">{d.name}</h2>
                    {staff.map((p) => (
                      <PersonBlock key={p.id} p={p} staff={staff} jobs={usable} canPlan={d.canPlan} departmentId={d.id} />
                    ))}
                  </div>
                );
              })}
            </>
          );
        }}
      </Load>
    </>
  );
}

function PersonBlock({ p, staff, jobs, canPlan, departmentId }: { p: Person; staff: Person[]; jobs: Res<typeof listCatalog>["items"]; canPlan: boolean; departmentId: string }) {
  const low = p.target && Number(p.monthPoints) < Number(p.target);
  const others = staff.filter((x) => x.id !== p.id);
  const own = p.templates.filter((t) => t.assigneeIds.length === 1).length;
  return (
    <Section
      title={<>{p.fullName} <span className="text-sm font-normal text-muted-foreground">{p.employeeCode}{p.jobTitle ? ` · ${p.jobTitle}` : ""}</span></>}
      description={
        <>
          Điểm dự kiến: {fmt(p.weeklyPoints)}/tuần (việc hằng tuần) · {fmt(p.monthPoints)} cả tháng · Tối thiểu tháng: {p.target ? fmt(p.target) : "chưa duyệt"}
          {low ? <Tag tone="wait" className="ml-2">Thấp hơn mức tối thiểu</Tag> : null}
        </>
      }
      actions={
        canPlan ? (
          <div className="flex flex-wrap gap-2">
            <FormDialog
              label="Thêm việc"
              icon={<Plus />}
              wide
              title={`Thêm việc lặp lại cho ${p.fullName}`}
              fields={[{ name: "job", label: "Mã công việc (đã duyệt)", type: "select", required: true, wide: true, options: jobs.map((j) => ({ value: j.code, label: `${j.code} – ${j.name}` })) }, ...fields({ title: "", expectedOutput: "" }, staff, p.id).map((x) => ({ ...x, required: x.name === "title" || x.name === "output" ? false : x.required }))]}
              submit="Lưu việc"
              done="Đã lưu việc lặp lại"
              onSubmit={(v) => {
                const j = jobs.find((x) => x.code === str(v.job));
                const b = body(v);
                return call("POST", "/work-templates", { ...b, departmentId, jobCode: str(v.job), title: b.title || j?.name, expectedOutput: b.expectedOutput || j?.componentDescription || j?.name });
              }}
              after={warn}
            >
              {whoPreview(staff)}
            </FormDialog>
            {own > 0 && others.length > 0 && (
              <FormDialog
                label="Sao chép lịch"
                icon={<Copy />}
                title={`Sao chép ${own} việc riêng của ${p.fullName}`}
                description="Chỉ sao chép việc một người làm. Việc chung không sao chép để tránh trùng đầu ra."
                fields={[{ name: "to", label: "Sang người", type: "select", required: true, options: others.map((x) => ({ value: x.id, label: x.fullName })) }]}
                submit="Sao chép"
                done={null}
                onSubmit={(v) => call("POST", "/work-templates/copy", { fromEmployeeId: p.id, toEmployeeId: str(v.to) })}
                after={(r) => toast.success(`Đã sao chép ${(r as { copied: number }).copied} việc`)}
              />
            )}
          </div>
        ) : null
      }
      flush
    >
      <DataTable
        rows={p.templates}
        rowKey={(t) => t.id}
        empty="Chưa có việc lặp lại"
        cols={[
          { key: "t", header: "Việc", mobile: "title", cell: (t) => <><span className="font-medium">{t.title}</span><span className="block text-xs text-muted-foreground">{t.jobCode}{t.scopeKey ? ` · ${t.scopeKey}` : ""}{t.assigneeIds.length > 1 ? ` · việc chung ${t.assigneeIds.length} người` : ""}</span></> },
          { key: "r", header: "Lặp lại", cell: (t) => (t.recurrence === "BIWEEKLY" && t.anchorWeek ? `${RECUR.BIWEEKLY} từ ${weekText(t.anchorWeek).split(" (")[0]}` : RECUR[t.recurrence]) },
          { key: "d", header: "Thời gian", cell: (t) => `${WEEKDAYS[t.startWeekday]} – ${WEEKDAYS[t.dueWeekday]}` },
          { key: "q", header: "Q", num: true, cell: (t) => fmt(t.scaleFactor, 1) },
          { key: "s", header: "Phần của người này", num: true, cell: (t) => (t.assigneeIds.length > 1 ? fmtRate(t.shareOf[p.id]!) : "100%") },
          { key: "p", header: "Điểm/lần", num: true, cell: (t) => (t.points ? fmt(Number(t.points) * Number(t.shareOf[p.id])) : <Tag tone="bad">Mã chưa duyệt</Tag>) },
          ...(canPlan
            ? [{
                key: "x", header: "Thao tác", mobile: "bare" as const, cell: (t: Tpl) => (
                  <div className="flex flex-wrap gap-1">
                    <FormDialog label="Sửa" icon={<Pencil />} wide title={`Sửa "${t.title}"`} description="Thay đổi áp dụng từ lần tạo việc tiếp theo; việc đã tạo giữ nguyên." fields={fields(t, staff, p.id)} submit="Lưu" done="Đã cập nhật" onSubmit={(v) => call("PATCH", `/work-templates/${t.id}`, body(v))} after={warn}>
                      {whoPreview(staff)}
                    </FormDialog>
                    <FormDialog label="Ngừng" icon={<Archive />} title={`Ngừng việc "${t.title}"?`} description={t.assigneeIds.length > 1 ? "Việc chung: ngừng cho tất cả người tham gia. Việc đã tạo không bị ảnh hưởng." : "Các việc đã tạo không bị ảnh hưởng."} submit="Ngừng" done="Đã ngừng việc lặp lại" onSubmit={() => call("DELETE", `/work-templates/${t.id}`)} />
                  </div>
                ),
              }]
            : []),
        ]}
      />
    </Section>
  );
}
