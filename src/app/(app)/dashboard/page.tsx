"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Meter, pctOf, TrendLine } from "@/components/app/charts";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, MonthPick, useFilters } from "@/components/app/filters";
import { Empty, Load, Notice, PageHeader, Section, Stat } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { GradeTag, OverdueTag, ReportTag, TaskTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { vnMonth } from "@/domain/time";
import { type Json, qs, type Res, useApi } from "@/lib/client";
import { fmt, fmtDateTime, fmtKpi, fmtMonth } from "@/lib/labels";
import type { dashboard, trend } from "@/server/services/overview";

type Data = Res<typeof dashboard>;
type Trend = Json<Awaited<ReturnType<typeof trend>>>;

export default function Dashboard() {
  const me = useMe();
  const wide = me.can.approve || me.can.manage;
  const [f, set] = useFilters({ month: vnMonth(), dept: "" });
  const res = useApi<Data>(`/dashboard/summary${qs({ month: f.month, departmentId: f.dept })}`);
  return (
    <>
      <PageHeader title="Tổng quan" description={`Số liệu tháng ${fmtMonth(f.month)}`} />
      <FilterBar>
        <MonthPick value={f.month} onChange={(month) => set({ month })} />
        {wide && <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all={me.can.approve ? "Toàn công ty" : "Các bộ phận phụ trách"} />}
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <>
            {d.management && <Management d={d.management} month={f.month} dept={f.dept} />}
            {d.admin && <Admin d={d.admin} />}
            {d.personal && <Personal d={d.personal} month={f.month} heading={!!d.management} />}
            {!d.management && !d.admin && !d.personal && <Empty title="Tài khoản chưa gắn hồ sơ nhân viên">Liên hệ quản trị hệ thống để gắn hồ sơ hoặc phân quyền bộ phận.</Empty>}
          </>
        )}
      </Load>
    </>
  );
}

function Management({ d, month, dept }: { d: NonNullable<Data["management"]>; month: string; dept: string }) {
  const me = useMe();
  const sum = (k: "overdue" | "pendingTasks" | "missingTarget" | "openAppeals") => d.departments.reduce((a, x) => a + x[k], 0);
  const waiting = d.departments.reduce((a, x) => a + (x.statusCounts.CHO_NGHIEM_THU ?? 0), 0);
  const lead = me.can.approve;
  const todo = [
    { n: d.pending.reports, label: "bảng KPI tháng chờ phê duyệt", href: "/monthly/approval" },
    { n: d.pending.targets, label: "đề xuất điểm KPI tối thiểu chờ duyệt", href: `/admin/kpi-targets?month=${month}` },
    { n: d.pending.exceptions, label: "ngoại lệ chờ quyết định", href: "/exceptions" },
    { n: d.pending.adjustments, label: "đề xuất điểm cộng/trừ chờ duyệt", href: "/exceptions?tab=adjustments" },
    { n: d.pending.appeals, label: "khiếu nại chưa giải quyết", href: "/appeals/manage" },
  ].filter((x) => x.n > 0);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Chờ nghiệm thu" value={waiting} href="/reviews/queue" hint="gói việc trong tháng" />
        <Stat label="Quá hạn" value={sum("overdue")} href={`/tasks${qs({ month, dept, overdue: "1" })}`} tone={sum("overdue") ? "bad" : undefined} hint={sum("overdue") ? "Cần xử lý" : "Không có việc trễ"} />
        <Stat label="Chưa duyệt điểm tối thiểu" value={sum("missingTarget")} href={`/admin/kpi-targets?month=${month}`} tone={sum("missingTarget") ? "wait" : undefined} hint={sum("missingTarget") ? "Chặn khóa KPI tháng" : "Đã đủ"} />
        <Stat label="Khiếu nại đang mở" value={sum("openAppeals")} href="/appeals/manage" tone={sum("openAppeals") ? "wait" : undefined} hint={sum("openAppeals") ? "Chặn khóa KPI tháng" : "Không có"} />
      </div>
      {todo.length > 0 && (
        <Section title={lead ? "Chờ anh/chị quyết định" : "Đang chờ xử lý"} flush>
          <ul className="divide-y">
            {todo.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-accent/50">
                  <span className="min-w-7 text-right text-base font-semibold">{t.n}</span>
                  <span className="flex-1">{t.label}</span>
                  <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Theo bộ phận" flush description="Số người loại A/B/C chỉ hiện sau khi KPI tháng của bộ phận đã khóa.">
        <DataTable
          rows={d.departments}
          rowKey={(r) => r.departmentId}
          cols={[
            { key: "d", header: "Bộ phận", mobile: "title", cell: (r) => <Link className="font-medium text-primary hover:underline" href={`/monthly/department${qs({ month, dept: r.departmentId })}`}>{r.departmentName}</Link> },
            { key: "e", header: "Nhân sự", num: true, cell: (r) => r.employees },
            { key: "a", header: "Điểm giao", num: true, cell: (r) => fmt(r.assignedPoints) },
            { key: "w", header: "Điểm đạt", num: true, cell: (r) => fmt(r.awardedPoints) },
            { key: "o", header: "Quá hạn", num: true, cell: (r) => r.overdue },
            { key: "p", header: "Chưa nghiệm thu", num: true, cell: (r) => r.pendingTasks },
            { key: "g", header: "A / B / C", num: true, cell: (r) => (r.grades ? `${r.grades.A} / ${r.grades.B} / ${r.grades.C}` : <span className="text-muted-foreground">chưa khóa</span>) },
            { key: "s", header: "KPI tháng", cell: (r) => (r.reportId ? <Link href={`/monthly/reports/${r.reportId}`}><ReportTag value={r.reportStatus} /></Link> : <ReportTag value={r.reportStatus} />) },
            { key: "b", header: "Điều kiện còn thiếu", num: true, cell: (r) => (r.isOfficial ? "—" : r.blockers) },
          ]}
        />
      </Section>
      <Section title="Khối lượng đã giao so với điểm tối thiểu" description="Chỉ so với mục tiêu riêng của từng người. Điểm giữa các vị trí khác nhau không dùng để xếp hạng." flush>
        <DataTable
          rows={d.workload}
          rowKey={(r) => r.employeeId}
          pageSize={12}
          empty="Chưa có nhân sự trong phạm vi"
          cols={[
            { key: "n", header: "Nhân viên", mobile: "title", sort: (r) => r.employeeCode, cell: (r) => <><span className="font-medium">{r.fullName}</span> <span className="block text-xs text-muted-foreground">{r.employeeCode} · {r.jobTitle}</span></> },
            { key: "d", header: "Bộ phận", sort: (r) => r.departmentName, cell: (r) => r.departmentName },
            { key: "t", header: "Tối thiểu (T)", num: true, cell: (r) => (r.target ? fmt(r.target) : <span className="text-muted-foreground">chưa duyệt</span>) },
            { key: "g", header: "Đã giao (G)", num: true, cell: (r) => fmt(r.assigned) },
            { key: "a", header: "Đã đạt", num: true, cell: (r) => fmt(r.awarded) },
            { key: "p", header: "G / T", num: true, sort: (r) => (r.target ? Number(r.assigned) / Number(r.target) : null), cell: (r) => pctOf(r.assigned, r.target) },
            { key: "m", header: "Mức giao việc", className: "min-w-36 align-middle", cell: (r) => (r.target ? <Meter value={r.assigned} max={r.target} label={`Đã giao ${fmt(r.assigned)} trên mục tiêu ${fmt(r.target)} điểm (${pctOf(r.assigned, r.target)})`} /> : null) },
          ]}
        />
      </Section>
      <DepartmentTrend dept={dept} />
    </>
  );
}

function DepartmentTrend({ dept }: { dept: string }) {
  const res = useApi<Trend>(`/dashboard/monthly-trend${qs({ scope: "departments", months: 6, departmentId: dept })}`);
  return (
    <Section title="KPI bình quân các tháng đã khóa" description="Phần trăm so với mục tiêu riêng của từng người, tối đa 6 tháng gần nhất.">
      <Load res={res}>
        {(t) => {
          if (t.scope !== "departments" || !t.points.length) return <Empty title="Chưa có tháng nào được khóa">Xu hướng chỉ dùng số liệu chính thức.</Empty>;
          const byDept = new Map<string, typeof t.points>();
          for (const p of t.points) byDept.set(p.departmentName, [...(byDept.get(p.departmentName) ?? []), p]);
          return (
            <>
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {[...byDept].map(([name, ps]) => (
                  <figure key={name}>
                    <figcaption className="mb-1 font-medium">{name}</figcaption>
                    <TrendLine name={`KPI bình quân ${name}`} height={160} points={ps.map((p) => ({ month: p.month, value: Number(p.averageKpi), note: `${p.employees} người` }))} />
                  </figure>
                ))}
              </div>
              <details className="mt-3">
                <summary className="w-fit text-primary">Xem dạng bảng</summary>
                <div className="mt-2 -mx-4">
                  <DataTable rows={t.points} rowKey={(p) => p.month + p.departmentId} cols={[
                    { key: "m", header: "Tháng", mobile: "title", sort: (p) => p.month, cell: (p) => `${fmtMonth(p.month)} · ${p.departmentName}` },
                    { key: "e", header: "Nhân sự", num: true, cell: (p) => p.employees },
                    { key: "k", header: "KPI bình quân", num: true, cell: (p) => `${fmtKpi(p.averageKpi)}%` },
                    { key: "g", header: "A / B / C", num: true, cell: (p) => `${p.A} / ${p.B} / ${p.C}` },
                  ]} />
                </div>
              </details>
            </>
          );
        }}
      </Load>
    </Section>
  );
}

function Personal({ d, month, heading }: { d: NonNullable<Data["personal"]>; month: string; heading: boolean }) {
  return (
    <>
      {heading && <h2 className="mt-8 mb-3 text-lg font-semibold">Công việc của tôi</h2>}
      {!d.target && <Notice tone="wait">Chưa thiết lập/duyệt điểm tối thiểu tháng {fmtMonth(month)}. Liên hệ người quản lý.</Notice>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Việc trong tuần này" value={d.weekTasks} href="/my/tasks?view=week" />
        <Stat label="Chờ nghiệm thu" value={d.pendingReview} href={`/my/tasks?month=${month}&status=CHO_NGHIEM_THU`} />
        <Stat label="Quá hạn" value={d.overdue} href={`/my/tasks?month=${month}&overdue=1`} tone={d.overdue ? "bad" : undefined} hint={d.overdue ? "Cần xử lý" : "Không có việc trễ"} />
        <Stat label={d.isOfficial ? "KPI chính thức" : "KPI tạm tính"} value={d.kpi === null ? "Chưa tính được" : `${fmtKpi(d.kpi)}%`} href={`/my/kpi?month=${month}`} hint={d.grade ? <GradeTag grade={d.grade} official={d.isOfficial} /> : `Điểm đạt ${fmt(d.awardedPoints)} / mục tiêu ${fmt(d.target)}`} />
      </div>
      <Section title="Việc sắp đến hạn" actions={<Button asChild size="sm" variant="outline"><Link href="/my/tasks">Tất cả việc của tôi</Link></Button>} flush>
        {d.upcoming.length ? (
          <ul className="divide-y">
            {d.upcoming.map((t) => (
              <li key={t.id}>
                <Link href={`/my/tasks/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-accent/50">
                  <span className="min-w-0 flex-1 basis-60 font-medium">{t.title}</span>
                  <span className="text-muted-foreground">Hạn {fmtDateTime(t.dueAt)}</span>
                  {t.isOverdue && <OverdueTag />}
                  <TaskTag value={t.status} />
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty title="Không có việc sắp đến hạn" />}
      </Section>
    </>
  );
}

const Admin = ({ d }: { d: NonNullable<Data["admin"]> }) => (
  <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Stat label="Tài khoản đang dùng" value={d.usersActive} href="/admin/users" hint={d.notActivated ? `${d.notActivated} chưa kích hoạt` : "Đã kích hoạt hết"} />
    <Stat label="Tài khoản bị khóa" value={d.locked} href="/admin/users" />
    <Stat label="Mã công việc chờ duyệt" value={`${d.jobsPending} / ${d.jobsTotal}`} href="/catalog?status=PENDING" hint="Không dùng chấm KPI" />
    <Stat label="Lần nhập dữ liệu gần nhất" value={<span className="text-base">{d.lastImport ? fmtDateTime(d.lastImport.at) : "Chưa có"}</span>} />
  </div>
);
