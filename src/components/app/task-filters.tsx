"use client";
import { vnMonth } from "@/domain/time";
import { qs } from "@/lib/client";
import { TASK_STATUS } from "@/lib/labels";
import { DeptPick, FilterBar, MonthPick, Pick, Search, thisWeek, useFilters, WeekPick } from "./filters";

/** Bộ lọc chung cho danh sách việc cá nhân và của bộ phận. */
export function useTaskFilters() {
  const [f, set] = useFilters({ view: "month", month: vnMonth(), week: thisWeek(), dept: "", status: "", overdue: "", q: "", page: "1" });
  const query = qs({
    month: f.view === "month" ? f.month : "",
    weekStart: f.view === "week" ? f.week : "",
    departmentId: f.dept,
    status: f.status,
    overdue: f.overdue,
    q: f.q,
    page: f.page,
    pageSize: 25,
  });
  return { f, set, query };
}

export function TaskFilterBar({ f, set, dept }: Pick_<ReturnType<typeof useTaskFilters>, "f" | "set"> & { dept?: boolean }) {
  return (
    <FilterBar>
      <Pick label="Xem theo" value={f.view} onChange={(view) => set({ view })} options={[{ value: "month", label: "Kỳ ghi điểm" }, { value: "week", label: "Tuần giao việc" }]} />
      {f.view === "week" ? <WeekPick value={f.week} onChange={(week) => set({ week })} /> : <MonthPick value={f.month} onChange={(month) => set({ month })} />}
      {dept && <DeptPick value={f.dept} onChange={(d) => set({ dept: d })} all="Tất cả" />}
      <Pick label="Trạng thái" value={f.status} onChange={(status) => set({ status })} all="Tất cả" options={Object.entries(TASK_STATUS).map(([value, label]) => ({ value, label }))} />
      <Pick label="Thời hạn" value={f.overdue} onChange={(overdue) => set({ overdue })} all="Tất cả" options={[{ value: "1", label: "Chỉ việc quá hạn" }]} />
      <Search value={f.q} onChange={(q) => set({ q })} placeholder="Tên hoặc mã công việc" />
    </FilterBar>
  );
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };
