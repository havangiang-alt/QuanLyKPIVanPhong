"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { addDays, vnDate, weekStartOf } from "@/domain/time";
import { parseTime } from "@/lib/date-input";
import { type ApiError, call, errorText, qs, refreshAll, type Res, useApi } from "@/lib/client";
import { fmt, fmtMonth, fmtNum, fmtRate, PRIORITY } from "@/lib/labels";
import type { listCatalog } from "@/server/services/catalog";
import type { listEmployees } from "@/server/services/org";
import type { listPolicies } from "@/server/services/policy";
import type { createTask, previewTask } from "@/server/services/tasks";
import { type Field, FieldInput, type Value } from "./fields";
import { thisWeek, useDepartments, weekOptions, weekText } from "./filters";
import { list, str } from "./form-dialog";
import { Load, Notice, PageHeader, Section } from "./page";
import { Tag } from "./status";
import type { Detail } from "./task-detail";

type Catalog = Res<typeof listCatalog>;
type Preview = Res<typeof previewTask>;
type Saved = { id: string; publishState?: string; workPlanId?: string };
const vnDay = (iso: string) => vnDate(new Date(iso));
const vnTime = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(11, 16);
const pctToNumber = (s: string | undefined) => Number((s ?? "").replace(",", ".")) || 0;

export function TaskForm({ dept, week, edit }: { dept: string | null; week: string | null; edit?: Detail }) {
  const router = useRouter();
  const { scoped, ready } = useDepartments();
  const w0 = week ?? thisWeek();
  const [v, setV] = useState<Record<string, Value>>(() =>
    edit
      ? {
          dept: edit.departmentId,
          week: edit.workWeekStart,
          job: edit.jobCode,
          title: edit.title,
          output: edit.expectedOutput,
          checklist: edit.checklist.join("\n"),
          notes: edit.managerNotes ?? "",
          startDate: vnDay(edit.startAt),
          startTime: vnTime(edit.startAt),
          dueDate: vnDay(edit.dueAt),
          dueTime: vnTime(edit.dueAt),
          units: String(Number(edit.unitQuantity)).replace(".", ","),
          scale: String(Number(edit.scaleFactor)),
          scaleReason: edit.scaleReason ?? "",
          scope: edit.scopeKey ?? "",
          priority: edit.priority,
          evidence: edit.evidenceRequired,
          who: edit.assignments.map((a) => a.employeeId),
          custom: new Set(edit.assignments.map((a) => Number(a.allocationShare).toFixed(4))).size > 1,
          adHoc: "",
          dupReason: edit.duplicateReason ?? "",
          cross: false,
        }
      : {
          dept: dept ?? "",
          week: w0,
          job: "",
          title: "",
          output: "",
          checklist: "",
          notes: "",
          startDate: w0,
          startTime: "08:00",
          dueDate: addDays(w0, 4),
          dueTime: "17:30",
          units: "1",
          scale: "1",
          scaleReason: "",
          scope: "",
          priority: "NORMAL",
          evidence: false,
          who: [],
          custom: false,
          adHoc: "",
          dupReason: "",
          cross: false,
        },
  );
  const [shares, setShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(edit?.assignments.map((a) => [a.employeeId, String(Math.round(Number(a.allocationShare) * 1e6) / 1e4).replace(".", ",")]) ?? []),
  );
  const [preview, setPreview] = useState<{ data?: Preview; error?: string }>({});
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (x: Value) => setV((s) => ({ ...s, [k]: x }));

  const deptId = str(v.dept) || (scoped.length === 1 ? scoped[0]!.id : "");
  const department = scoped.find((d) => d.id === deptId);
  const month = (str(v.dueDate) || vnDate()).slice(0, 7);
  const catalog = useApi<Catalog>(department ? `/catalog${qs({ departmentCode: department.code, month })}` : null);
  // Việc liên nhóm: trưởng phòng chọn được người của nhóm khác
  const staff = useApi<Res<typeof listEmployees>>(deptId ? `/employees${qs({ departmentId: v.cross === true ? "" : deptId })}` : null);
  const policies = useApi<{ items: Res<typeof listPolicies> }>("/kpi/policies");
  const jobs = (catalog.data?.items ?? []).filter((j) => !j.isArchived && j.departmentId === deptId);
  const job = jobs.find((j) => j.code === str(v.job));
  const policy =
    [...(policies.data?.items ?? [])]
      .filter((p) => p.approvalState === "APPROVED" && (p.effectiveFromMonth ?? "") <= month)
      .sort((a, b) => (b.effectiveFromMonth ?? "").localeCompare(a.effectiveFromMonth ?? ""))[0] ?? policies.data?.items[0];
  const kpi7 = policy?.calcMode === "KPI7";
  const who = list(v.who);
  const custom = v.custom === true && who.length > 1;

  // Tên, sản phẩm và tiêu chí lấy từ danh mục; người giao có thể bổ sung chi tiết
  const pickJob = (code: Value) => {
    const j = jobs.find((x) => x.code === code);
    setV((s) => ({ ...s, job: code, ...(j ? { title: j.name, output: j.componentDescription, checklist: j.acceptanceCriteria ?? "" } : {}) }));
  };
  const pickWeek = (w: Value) => setV((s) => ({ ...s, week: w, startDate: str(w), dueDate: addDays(str(w), 4) }));
  // Tuần đi theo ngày bắt đầu; hạn không được trước ngày bắt đầu
  const pickStart = (d: Value) =>
    setV((s) => (str(d) ? { ...s, startDate: d, ...(edit ? {} : { week: weekStartOf(str(d)) }), dueDate: str(s.dueDate) && str(s.dueDate) < str(d) ? d : str(s.dueDate) } : { ...s, startDate: d }));
  const pickDept = (d: Value) => setV((s) => ({ ...s, dept: d, job: "", who: [] }));

  const body = useMemo(
    () => ({
      departmentCode: department?.code ?? "",
      workWeekStart: str(v.week),
      jobCode: str(v.job),
      title: str(v.title),
      expectedOutput: str(v.output),
      checklist: str(v.checklist).split("\n").map((x) => x.trim()).filter(Boolean),
      managerNotes: str(v.notes),
      startAt: `${str(v.startDate)}T${parseTime(str(v.startTime)) ?? str(v.startTime)}:00+07:00`,
      dueAt: `${str(v.dueDate)}T${parseTime(str(v.dueTime)) ?? str(v.dueTime)}:00+07:00`,
      unitQuantity: str(v.units),
      scaleFactor: str(v.scale) || "1",
      scaleReason: str(v.scaleReason),
      scopeKey: str(v.scope),
      priority: str(v.priority),
      evidenceRequired: v.evidence === true,
      assignees: list(v.who).map((employeeId) => ({ employeeId, ...(custom ? { allocationShare: String(Math.round(pctToNumber(shares[employeeId]) * 1e4) / 1e6) } : {}) })),
      adHocReason: str(v.adHoc),
      duplicateReason: str(v.dupReason),
      backfillReason: str(v.backfill),
    }),
    [v, shares, department?.code, custom],
  );
  const can = !!(body.departmentCode && body.jobCode && who.length && body.title.length > 2 && body.expectedOutput.length > 2 && pctToNumber(body.unitQuantity) > 0);
  const key = can ? JSON.stringify(body) : "";
  const editId = edit?.id;
  useEffect(() => {
    if (!key) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const data = await call<Preview>("POST", `/tasks/preview${qs({ selfId: editId })}`, JSON.parse(key));
        if (live) setPreview({ data });
      } catch (e) {
        if (live) setPreview({ error: errorText(e) });
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, editId]);
  const pv = can ? preview : {};
  const dupScope = !!pv.data?.warnings.some((x) => x.code === "DUPLICATE_SCOPE") || error?.code === "DUPLICATE_SCOPE";
  const published = error?.code === "PLAN_PUBLISHED";
  // Hạn đã qua: ghi nhận bổ sung việc đã làm, giao ngay
  const dueTime = parseTime(str(v.dueTime));
  const pastDue = !edit && !!str(v.dueDate) && !!dueTime && new Date(`${str(v.dueDate)}T${dueTime}:00+07:00`) < new Date();

  const save = async (more: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r: Saved = edit ? await call<Saved>("PATCH", `/tasks/${edit.id}`, body) : await call<Res<typeof createTask>>("POST", "/tasks", body);
      toast.success(edit ? "Đã lưu bản nháp" : r.publishState === "PUBLISHED" ? "Đã giao việc" : "Đã thêm vào kế hoạch nháp");
      await refreshAll();
      if (more) {
        setV((s) => ({ ...s, job: "", title: "", output: "", checklist: "", notes: "", scope: "", scale: "1", scaleReason: "", units: "1", who: [], custom: false, dupReason: "" }));
        setPreview({});
        window.scrollTo({ top: 0 });
      } else router.push(r.workPlanId ? `/work-plans/${r.workPlanId}` : `/tasks/${r.id}`);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const weeks = weekOptions(5, 6);
  if (!weeks.some((o) => o.value === str(v.week))) weeks.push({ value: str(v.week), label: weekText(str(v.week)) });
  const special: Record<string, (x: Value) => void> = { job: pickJob, week: pickWeek, dept: pickDept, startDate: pickStart };
  const F = (f: Field) => <FieldInput key={f.name} f={f} value={f.name === "dept" ? deptId : (v[f.name] ?? "")} onChange={special[f.name] ?? set(f.name)} />;

  return (
    <>
      <PageHeader
        title={edit ? "Sửa việc nháp" : "Giao việc"}
        description="Việc được lưu nháp trong kế hoạch tuần và chỉ gửi tới nhân viên khi công bố kế hoạch."
        back={edit ? { href: `/tasks/${edit.id}`, label: "Chi tiết việc" } : { href: "/work-plans", label: "Kế hoạch tuần" }}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const by = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          void save(by?.value === "more");
        }}
        className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]"
      >
        <div className="min-w-0">
          <Section title="Công việc">
            <div className="grid gap-4 sm:grid-cols-2">
              {F({ name: "dept", label: "Bộ phận", type: "select", required: true, disabled: !!edit, options: scoped.map((d) => ({ value: d.id, label: d.name })) })}
              {F({ name: "week", label: "Tuần", type: "select", required: true, disabled: !!edit, options: weeks })}
              {F({
                name: "job",
                label: "Mã công việc",
                type: "select",
                required: true,
                wide: true,
                disabled: !department,
                options: jobs.map((j) => ({ value: j.code, label: `${j.code} – ${j.name}${j.officialEnabled ? ` (D${j.complexity})` : " – chưa được áp dụng tính KPI"}`, disabled: !j.officialEnabled })),
                hint: job ? `Đơn vị: ${job.unit}. Điểm chuẩn ${fmtNum(job.basePoints)}${kpi7 ? "" : " mỗi đơn vị"}.${job.exclusions ? ` Không bao gồm: ${job.exclusions}` : ""}` : "Mã chưa được phê duyệt không thể giao để tính KPI.",
              })}
              {F({ name: "title", label: "Tên việc", required: true, wide: true })}
              {F({ name: "output", label: "Kết quả cần bàn giao", type: "textarea", required: true, wide: true })}
              {F({ name: "checklist", label: "Tiêu chí nghiệm thu", type: "textarea", wide: true, hint: "Mỗi dòng là một tiêu chí." })}
              {F({ name: "scope", label: "Ca / khu vực / phạm vi", wide: true, hint: "Dùng để phân biệt các đầu ra và tránh giao trùng." })}
            </div>
          </Section>
          <Section title="Khối lượng và thời hạn">
            <div className="grid gap-4 sm:grid-cols-2">
              {!kpi7 && F({ name: "units", label: `Số lượng (U)${job ? `, ${job.unit}` : ""}`, type: "number", required: true })}
              {F({ name: "scale", label: "Hệ số quy mô (Q)", type: "select", wide: kpi7, hint: kpi7 && job && !job.scaleRules ? "Mã này chưa có ngưỡng hệ số được phê duyệt nên chỉ dùng hệ số 1." : job?.scaleUnit ? `Căn cứ: ${job.scaleUnit}.` : undefined, options: (policy?.scaleFactors ?? ["1"]).map((x) => String(Number(x))).map((x) => ({ value: x, label: `${fmtNum(x)}${job?.scaleRules?.[x] ? ` – ${job.scaleRules[x]}` : ""}`, disabled: kpi7 && x !== "1" && !job?.scaleRules?.[x] })) })}
              {Number(str(v.scale)) !== 1 && F({ name: "scaleReason", label: kpi7 ? "Căn cứ khối lượng thực tế" : "Lý do áp dụng hệ số quy mô", required: true, wide: true })}
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                {F({ name: "startDate", label: "Ngày bắt đầu", type: "date", required: true })}
                {F({ name: "startTime", label: "Giờ bắt đầu", type: "time", required: true })}
              </div>
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                {F({ name: "dueDate", label: "Hạn hoàn thành", type: "date", required: true })}
                {F({ name: "dueTime", label: "Giờ đến hạn", type: "time", required: true })}
              </div>
              {F({ name: "priority", label: "Mức ưu tiên", type: "select", options: Object.entries(PRIORITY).map(([value, label]) => ({ value, label })) })}
              <div className="self-end pb-2">{F({ name: "evidence", label: "Bắt buộc có tệp minh chứng", type: "checkbox" })}</div>
              {F({ name: "notes", label: "Ghi chú của phụ trách", type: "textarea", rows: 2, wide: true })}
            </div>
          </Section>
          <Section title="Người thực hiện">
            {!deptId ? (
              <p className="text-muted-foreground">Chọn bộ phận trước.</p>
            ) : (
              <Load res={staff}>
                {(s) => (
                  <div className="space-y-4">
                    {kpi7 && scoped.length > 1 && F({ name: "cross", label: "Có người của nhóm khác cùng tham gia", type: "checkbox" })}
                    {F({
                      name: "who",
                      label: "Chọn một hoặc nhiều người",
                      type: "checks",
                      required: true,
                      options: s.items
                        .filter((e) => e.employmentStatus !== "INACTIVE")
                        .map((e) => ({ value: e.id, label: `${e.fullName} – ${e.jobTitle}${e.departmentId !== deptId ? `, ${e.departmentName}` : ""}${e.employmentStatus === "LEAVE" ? " (đang nghỉ)" : ""}`, disabled: e.employmentStatus !== "ACTIVE" })),
                    })}
                    {who.length > 1 && F({ name: "custom", label: "Chia tỷ phần riêng", type: "checkbox", hint: kpi7 ? "Mặc định chia đều. Tổng tỷ phần phải bằng 100%." : "Mặc định chia đều. Chỉ dùng được khi lãnh đạo đã cho phép tại mục Điều kiện vận hành." })}
                    {custom && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {who.map((id) => (
                          <FieldInput key={id} f={{ name: id, label: `${s.items.find((e) => e.id === id)?.fullName ?? ""} (%)`, type: "number", required: true }} value={shares[id] ?? ""} onChange={(x) => setShares((o) => ({ ...o, [id]: str(x) }))} />
                        ))}
                        <p className="text-muted-foreground sm:col-span-2">Tổng: {fmtNum(Math.round(who.reduce((a, id) => a + pctToNumber(shares[id]), 0) * 1e4) / 1e4)}% (phải bằng 100%)</p>
                      </div>
                    )}
                  </div>
                )}
              </Load>
            )}
          </Section>
          {!edit && (
            <Section title="Việc phát sinh">
              {pastDue && F({ name: "backfill", label: "Lý do ghi nhận bổ sung", required: true, wide: true, hint: `Hạn đã qua: việc được ghi nhận là "Ghi nhận bổ sung" (việc đã làm nhưng chưa kịp tạo), giao ngay và không tính quá hạn. Ngày bắt đầu lùi tối đa 30 ngày.` })}
              {F({ name: "adHoc", label: "Lý do giao đột xuất", required: published && !pastDue, hint: "Để trống nếu việc nằm trong kế hoạch. Khi có lý do, việc được giao ngay cho nhân viên, không chờ công bố kế hoạch tuần." })}
            </Section>
          )}
        </div>
        <aside className="lg:sticky lg:top-20">
          <Section title="Điểm dự kiến">
            {job && (
              <p className="mb-3 text-muted-foreground">
                Điểm chuẩn: D{job.complexity} × {fmtNum(policy?.pointFactor)} = {fmtNum(job.basePoints)}
              </p>
            )}
            {pv.error && <Notice tone="bad" className="mb-0">{pv.error}</Notice>}
            {!pv.data && !pv.error && <p className="text-muted-foreground">{can ? "Đang tính…" : "Chọn mã công việc, số lượng và người thực hiện để xem điểm."}</p>}
            {pv.data && (
              <div aria-live="polite">
                <p className="text-muted-foreground">{fmtNum(pv.data.jobSnapshot.basePoints)} {kpi7 ? "" : `× U ${str(v.units)} `}× Q {fmtNum(str(v.scale))}</p>
                <p className="text-2xl font-semibold">{fmt(pv.data.totalAssignedPoints)} điểm</p>
                <ul className="my-3 divide-y border-y">
                  {pv.data.assignments.map((a) => (
                    <li key={a.employeeId} className="flex justify-between gap-2 py-1.5">
                      <span>{a.fullName} <span className="text-muted-foreground">({fmtRate(a.allocationShare)})</span></span>
                      <span className="num font-medium">{fmt(a.assignedPoints)}</span>
                    </li>
                  ))}
                </ul>
                <p>Ghi vào KPI tháng <strong>{fmtMonth(pv.data.performanceMonth)}</strong></p>
                {pv.data.warnings.map((x) => <Notice key={x.code} tone="wait" className="mt-3 mb-0">{x.message}</Notice>)}
              </div>
            )}
            {dupScope && <div className="mt-3">{F({ name: "dupReason", label: "Lý do hai đầu ra độc lập", required: true })}</div>}
          </Section>
          {error && <Notice tone="bad">{errorText(error)}{published && " Điền mục Việc phát sinh."}</Notice>}
          {pastDue ? <p className="mb-2"><Tag tone="info">Ghi nhận bổ sung – giao ngay khi lưu</Tag></p> : str(v.adHoc).trim() && <p className="mb-2"><Tag tone="wait">Giao ngay khi lưu</Tag></p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" value="one" disabled={busy || !ready}>{edit ? "Lưu bản nháp" : pastDue ? "Ghi nhận việc đã làm" : str(v.adHoc).trim() ? "Giao việc ngay" : "Thêm vào kế hoạch"}</Button>
            {!edit && <Button type="submit" value="more" variant="outline" disabled={busy || !ready}>Lưu và thêm việc khác</Button>}
          </div>
        </aside>
      </form>
    </>
  );
}
