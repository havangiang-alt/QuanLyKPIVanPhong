"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addDays, addMonths, isoWeekLabel, vnDate, vnMonth, weekStartOf } from "@/domain/time";
import { type Res, useApi } from "@/lib/client";
import { fmtDate } from "@/lib/labels";
import type { listDepartments } from "@/server/services/org";
import type { Option } from "./fields";
import { useMe } from "./session";

/** Bộ lọc lưu trên URL để có thể gửi liên kết và quay lại đúng màn hình. */
export function useFilters<K extends string>(defaults: Record<K, string>) {
  const sp = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const values = Object.fromEntries(Object.entries<string>(defaults).map(([k, d]) => [k, sp.get(k) ?? d])) as Record<K, string>;
  const set = useCallback(
    (patch: Partial<Record<K, string>>) => {
      const n = new URLSearchParams(sp.toString());
      if (!("page" in patch)) n.delete("page");
      for (const [k, v] of Object.entries(patch) as [K, string][]) if (v === defaults[k]) n.delete(k); else n.set(k, v);
      const s = n.toString();
      router.replace(s ? `${path}?${s}` : path, { scroll: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sp, path, router],
  );
  return [values, set] as const;
}

export const FilterBar = ({ children }: { children: ReactNode }) => <div className="mb-4 flex flex-wrap items-end gap-x-3 gap-y-2.5 print:hidden">{children}</div>;

export const Labeled = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block min-w-0">
    <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
    {children}
  </label>
);

export function Pick({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: Option[]; all?: string }) {
  return (
    <Labeled label={label}>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} className="max-w-64 bg-card">
        {all !== undefined && <NativeSelectOption value="">{all}</NativeSelectOption>}
        {options.map((o) => <NativeSelectOption key={o.value} value={o.value} disabled={o.disabled}>{o.label}</NativeSelectOption>)}
      </NativeSelect>
    </Labeled>
  );
}

const Stepper = ({ label, text, prev, next, children }: { label: string; text?: string; prev: () => void; next: () => void; children: ReactNode }) => (
  <div>
    <span className="mb-1 block text-xs text-muted-foreground">{label}{text ? ` · ${text}` : ""}</span>
    <div className="flex items-center gap-1">
      <Button type="button" variant="outline" size="icon" className="bg-card" aria-label={`${label} trước`} onClick={prev}><ChevronLeft /></Button>
      {children}
      <Button type="button" variant="outline" size="icon" className="bg-card" aria-label={`${label} sau`} onClick={next}><ChevronRight /></Button>
    </div>
  </div>
);

/** Danh sách tháng thay cho input type=month (Firefox/Safari máy tính chưa hỗ trợ đầy đủ). */
export const monthOptions = (around = vnMonth(), back = 12, ahead = 6): Option[] =>
  Array.from({ length: back + ahead + 1 }, (_, i) => addMonths(around, ahead - i)).map((m) => ({ value: m, label: `Tháng ${m.slice(5)}/${m.slice(0, 4)}` }));

export function MonthPick({ value, onChange, label = "Tháng" }: { value: string; onChange: (m: string) => void; label?: string }) {
  const opts = monthOptions();
  if (!opts.some((o) => o.value === value)) opts.push({ value, label: `Tháng ${value.slice(5)}/${value.slice(0, 4)}` });
  return (
    <Stepper label={label} prev={() => onChange(addMonths(value, -1))} next={() => onChange(addMonths(value, 1))}>
      <NativeSelect aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="bg-card">
        {opts.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
      </NativeSelect>
    </Stepper>
  );
}

export const thisWeek = () => weekStartOf(vnDate());
export const weekText = (w: string) => `${isoWeekLabel(w)} (${fmtDate(w).slice(0, 5)} – ${fmtDate(addDays(w, 6))})`;
export const weekOptions = (back = 8, ahead = 6): Option[] =>
  Array.from({ length: back + ahead + 1 }, (_, i) => addDays(thisWeek(), (ahead - i) * 7)).map((w) => ({ value: w, label: weekText(w) }));

export function WeekPick({ value, onChange }: { value: string; onChange: (w: string) => void }) {
  const opts = weekOptions();
  if (!opts.some((o) => o.value === value)) opts.push({ value, label: weekText(value) });
  return (
    <Stepper label="Tuần" prev={() => onChange(addDays(value, -7))} next={() => onChange(addDays(value, 7))}>
      <NativeSelect aria-label="Tuần" value={value} onChange={(e) => onChange(e.target.value)} className="bg-card">
        {opts.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
      </NativeSelect>
    </Stepper>
  );
}

/** Bộ phận trong phạm vi quản lý: lãnh đạo/quản trị thấy tất cả, phụ trách chỉ thấy bộ phận được giao. */
export function useDepartments() {
  const me = useMe();
  const { data } = useApi<{ items: Res<typeof listDepartments> }>("/departments");
  const active = data?.items.filter((d) => d.isActive) ?? [];
  return { all: data?.items ?? [], scoped: me.can.approve ? active : active.filter((d) => me.scopes.some((s) => s.id === d.id)), ready: !!data };
}

export function DeptPick({ value, onChange, all }: { value: string; onChange: (id: string) => void; all?: string }) {
  const { scoped } = useDepartments();
  return <Pick label="Bộ phận" value={value} onChange={onChange} all={all} options={scoped.map((d) => ({ value: d.id, label: d.name }))} />;
}

/** Ô tìm kiếm có độ trễ, không gọi máy chủ theo từng phím. */
export function Search({ value, onChange, placeholder = "Tìm kiếm…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [text, setText] = useState(value);
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => cb.current(text), 350);
    return () => clearTimeout(t);
  }, [text, value]);
  return (
    <Labeled label="Tìm kiếm">
      <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="w-60 max-w-full bg-card" />
    </Labeled>
  );
}
