"use client";
import { Lock, MessageSquareWarning } from "lucide-react";
import { TrendLine } from "@/components/app/charts";
import { FilterBar, MonthPick, useFilters } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Extras, formulaText, TaskLines } from "@/components/app/month-sheet";
import { Empty, Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { GradeTag, Tag } from "@/components/app/status";
import { vnMonth } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDate, fmtKpi, fmtMonth, fmtNum } from "@/lib/labels";
import type { myKpi } from "@/server/services/monthly";

export default function MyKpi() {
  const me = useMe();
  const [f, set] = useFilters({ month: vnMonth() });
  const res = useApi<Res<typeof myKpi>>(me.employeeId ? `/me/kpi${qs({ month: f.month })}` : null);
  if (!me.employeeId) return <Empty title="Tài khoản này không gắn hồ sơ nhân viên" />;
  return (
    <>
      <PageHeader title="KPI của tôi" />
      <FilterBar><MonthPick value={f.month} onChange={(month) => set({ month })} /></FilterBar>
      <Load res={res}>
        {(d) => {
          const r = d.row;
          const p = d.policy;
          if (!r) return <Empty title={`Không có dữ liệu KPI tháng ${fmtMonth(d.month)}`} />;
          return (
            <>
              {!r.target && r.evaluation !== "NOT_EVALUATED_VALID_ABSENCE" && <Notice tone="wait">Chưa thiết lập/duyệt điểm tối thiểu tháng {fmtMonth(d.month)}. Liên hệ người quản lý.</Notice>}
              <Section
                title={`Tháng ${fmtMonth(d.month)}`}
                actions={d.isOfficial ? <Tag tone="lock" icon={Lock}>Chính thức, đã khóa ({d.reportCode})</Tag> : <Tag tone="wait">Tạm tính, chưa khóa</Tag>}
              >
                <div className="flex flex-col gap-x-8 gap-y-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-muted-foreground">{d.isOfficial ? "KPI chính thức" : "KPI tạm tính"}</p>
                    <p className="text-5xl font-semibold">{r.kpi === null ? "—" : `${fmtKpi(r.kpi)}%`}</p>
                    <div className="mt-1"><GradeTag grade={r.grade} official={d.isOfficial} evaluation={r.evaluation} /></div>
                  </div>
                  <dl className="grid flex-1 grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
                    {(
                      [
                        ["Điểm tối thiểu (T)", fmt(r.target)],
                        ["Điểm được giao (G)", fmt(r.assignedPoints)],
                        ["Điểm đạt (A)", fmt(r.awardedPoints)],
                        ["Tỷ lệ A/T", r.rawRate ? `${fmtKpi(r.rawRate)}%` : "—"],
                        ...(Number(p.bonusCap) + Number(p.penaltyCap) > 0 ? [["Điểm cộng", fmtNum(r.bonus)], ["Điểm trừ", fmtNum(r.penalty)]] : []),
                        ["Số việc", String(r.taskCount)],
                        ["Chưa nghiệm thu", String(r.pendingCount)],
                      ] as [string, string][]
                    ).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
                  </dl>
                </div>
                {d.isOfficial && d.scoreId && (
                  <div className="mt-4">
                    <FormDialog label="Khiếu nại kết quả tháng" icon={<MessageSquareWarning />} title={`Khiếu nại KPI tháng ${fmtMonth(d.month)}`} fields={[{ name: "reason", label: "Lý do và căn cứ", type: "textarea", rows: 5, required: true }]} submit="Gửi khiếu nại" done="Đã gửi khiếu nại" onSubmit={(v) => call("POST", "/appeals", { monthlyScoreId: d.scoreId, reason: str(v.reason) })} />
                  </div>
                )}
              </Section>
              {d.forecast && (
                <Section title="Dự báo cuối tháng" description="DỰ BÁO, không phải kết quả. Giả định các việc còn lại đều được nghiệm thu 100%.">
                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {([["Chỉ điểm đã đạt", d.forecast.earnedOnly], ["Thêm việc chờ nghiệm thu", d.forecast.withPending], ["Thêm mọi việc đang mở", d.forecast.withAll]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-semibold">{fmtKpi(v)}%</dd></div>)}
                  </dl>
                </Section>
              )}
              {!d.isOfficial && d.blockers.length > 0 && (
                <Notice title="Vì sao KPI chưa chính thức">
                  <ul className="mt-1 list-disc pl-4">{d.blockers.map((b, i) => <li key={i}>{b.message}</li>)}</ul>
                </Notice>
              )}
              <Section title="Khung xếp loại">
                <ul className="grid gap-2 sm:grid-cols-3">
                  {[
                    ["A", `từ ${fmtNum(p.aMin)} trở lên`],
                    ["B", `từ ${fmtNum(p.bMin)} đến dưới ${fmtNum(p.aMin)}`],
                    ["C", `dưới ${fmtNum(p.bMin)}`],
                  ].map(([g, text]) => <li key={g} className="flex items-center gap-2"><GradeTag grade={g} /> {text}</li>)}
                </ul>
                <p className="mt-3 text-muted-foreground">{formulaText(p)}</p>
              </Section>
              <Section title="Việc ghi điểm trong tháng" flush><TaskLines r={r} /></Section>
              {(r.adjustments.length > 0 || r.exceptions.length > 0) && <Section title="Điểm cộng, điểm trừ và ngoại lệ"><Extras r={r} /></Section>}
              {d.history.length > 0 && (
                <Section title="Các tháng đã khóa">
                  <TrendLine name="KPI cá nhân" points={[...d.history].reverse().filter((h) => h.kpi !== null).map((h) => ({ month: h.month, value: Number(h.kpi), note: `loại ${h.grade}` }))} refs={[{ value: Number(p.aMin), label: `A từ ${fmtNum(p.aMin)}` }, { value: Number(p.bMin), label: `B từ ${fmtNum(p.bMin)}` }]} />
                  <details className="mt-2">
                    <summary className="w-fit text-primary">Xem dạng bảng</summary>
                    <ul className="mt-2 space-y-1.5">{d.history.map((h) => <li key={h.scoreId} className="flex flex-wrap items-center gap-3"><span className="w-20">{fmtMonth(h.month)}</span>{h.kpi !== null && <strong>{fmtKpi(h.kpi)}%</strong>}<GradeTag grade={h.grade} evaluation={h.kpi === null ? "NOT_EVALUATED_VALID_ABSENCE" : null} /><span className="text-xs text-muted-foreground">{h.reportCode}, khóa {fmtDate(h.lockedAt)}</span></li>)}</ul>
                  </details>
                </Section>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}
