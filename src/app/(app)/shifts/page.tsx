"use client";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { DeptPick, FilterBar, Pick, thisWeek, useDepartments, useFilters, WeekPick } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { Empty, Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { Tag } from "@/components/app/status";
import { addDays, vnDate } from "@/domain/time";
import { call, qs, type Res, useApi } from "@/lib/client";
import { fmtDate } from "@/lib/labels";
import type { listEmployees } from "@/server/services/org";
import type { listShifts } from "@/server/services/shifts";

type Shift = Res<typeof listShifts>["items"][number];
const DAYS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const hour = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(11, 16);

export default function Shifts() {
  const me = useMe();
  const { scoped } = useDepartments();
  const [f, set] = useFilters({ week: thisWeek(), dept: "", mine: "" });
  const dept = scoped.find((d) => d.id === f.dept) ?? (scoped.length === 1 ? scoped[0] : undefined);
  const res = useApi<Res<typeof listShifts>>(`/shifts${qs({ from: f.week, to: addDays(f.week, 6), departmentId: me.can.manage ? f.dept : "", mine: f.mine })}`);
  const staff = useApi<Res<typeof listEmployees>>(me.can.manage && dept ? `/employees${qs({ departmentId: dept.id, status: "ACTIVE" })}` : null);
  const days = DAYS.map((label, i) => ({ label, date: addDays(f.week, i) }));
  return (
    <>
      <PageHeader title="Lịch ca, bàn giao" description="Ghi ca trực và bàn giao không tự sinh điểm KPI.">
        {me.can.manage && !me.can.approve && dept && (
          <FormDialog
            label="Xếp ca"
            icon={<CalendarPlus />}
            variant="default"
            size="default"
            wide
            title={`Xếp ca: ${dept.name}`}
            fields={[
              { name: "who", label: "Người trực", type: "select", required: true, options: (staff.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })) },
              { name: "name", label: "Tên ca", required: true, placeholder: "Ví dụ: Ca sáng" },
              { name: "site", label: "Vị trí", required: true, placeholder: "Ví dụ: Cổng chính", wide: true },
              { name: "start", label: "Bắt đầu", type: "datetime-local", required: true, value: `${f.week > vnDate() ? f.week : vnDate()}T06:00` },
              { name: "end", label: "Kết thúc", type: "datetime-local", required: true, value: `${f.week > vnDate() ? f.week : vnDate()}T14:00` },
              { name: "repeat", label: "Lặp lại trong (ngày liên tiếp)", type: "number", required: true, value: "1" },
              { name: "checklist", label: "Mục phải kiểm tra khi bàn giao (mỗi dòng một mục)", type: "textarea", value: "Sổ trực\nChìa khóa, thiết bị\nTình trạng khu vực" },
            ]}
            submit="Lưu lịch ca"
            done="Đã xếp ca"
            onSubmit={(v) => call("POST", "/shifts", { departmentId: dept.id, employeeId: str(v.who), name: str(v.name), site: str(v.site), startAt: `${str(v.start)}:00+07:00`, endAt: `${str(v.end)}:00+07:00`, repeatDays: Number(str(v.repeat)) || 1, checklist: str(v.checklist).split("\n").map((x) => x.trim()).filter(Boolean) })}
          />
        )}
      </PageHeader>
      <FilterBar>
        <WeekPick value={f.week} onChange={(week) => set({ week })} />
        {me.can.manage && <DeptPick value={f.dept} onChange={(d) => set({ dept: d })} all="Tất cả nhóm" />}
        {me.employeeId && <Pick label="Hiển thị" value={f.mine} onChange={(mine) => set({ mine })} options={[{ value: "", label: "Cả nhóm" }, { value: "1", label: "Chỉ ca của tôi" }]} />}
      </FilterBar>
      {me.can.manage && !me.can.approve && !dept && <p className="mb-4 text-muted-foreground">Chọn một nhóm để xếp ca.</p>}
      <Load res={res}>
        {(d) =>
          d.items.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {days.map((day) => {
                const rows = d.items.filter((s) => vnDate(new Date(s.startAt)) === day.date);
                if (!rows.length) return null;
                return (
                  <Section key={day.date} title={`${day.label}, ${fmtDate(day.date)}`} flush className="mb-0">
                    <ul className="divide-y">{rows.map((s) => <Item key={s.id} s={s} />)}</ul>
                  </Section>
                );
              })}
            </div>
          ) : <Section><Empty title="Chưa có ca trực trong tuần này" /></Section>
        }
      </Load>
    </>
  );
}

function Item({ s }: { s: Shift }) {
  return (
    <li>
      <Link href={`/shifts/${s.id}`} className="block px-4 py-3 hover:bg-accent/50">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{hour(s.startAt)}–{hour(s.endAt)} {s.name}</span>
          {s.isMine && <Tag tone="info">Ca của tôi</Tag>}
        </span>
        <span className="block">{s.fullName}</span>
        <span className="block text-muted-foreground">{s.site}, {s.departmentName}</span>
        <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
          {s.status === "CANCELLED" && <Tag>Đã hủy</Tag>}
          {s.handover && (s.handover.confirmed ? <Tag tone="good">Đã bàn giao đủ hai bên</Tag> : <Tag tone="wait">Chờ người sau xác nhận</Tag>)}
          {s.received && !s.received.confirmed && <Tag tone="wait">Cần nhận bàn giao</Tag>}
          {(s.handover?.needsAction || s.received?.needsAction) && <Tag tone="bad">Có ngoại lệ</Tag>}
        </span>
      </Link>
    </li>
  );
}
