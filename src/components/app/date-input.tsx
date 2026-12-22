"use client";
import { CalendarDays } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { isoToVn, parseTime, parseVnDate } from "@/lib/date-input";
import { cn } from "@/lib/utils";

type Common = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type">;

/**
 * Giữ chữ người dùng đang gõ; chỉ báo giá trị ra ngoài khi đã hợp lệ.
 * Giá trị do chính ô này báo ra (kể cả "" khi đang gõ dở) không được ghi đè chữ đang gõ:
 * trước đây gõ 25/12/2026 thì tới "25/12/202" ô báo "" và tự xóa, chỉ còn lại "6".
 */
function useTyped(value: string, show: (v: string) => string) {
  const [text, setText] = useState(() => show(value));
  const [seen, setSeen] = useState(value);
  const [mine, setMine] = useState<string | null>(null);
  // Giá trị bị đổi từ bên ngoài (chọn tuần, chọn lịch, làm trống biểu mẫu…): hiển thị lại
  if (value !== seen) {
    setSeen(value);
    if (value !== mine) setText(show(value));
    setMine(null);
  }
  const type = (t: string, emitted: string) => {
    setText(t);
    setMine(emitted);
  };
  return [text, type] as const;
}

/** Ô ngày dd/mm/yyyy, có nút mở lịch. Giá trị là yyyy-mm-dd hoặc "" khi chưa hợp lệ. */
export function DateInput({ value, onChange, className, disabled, ...rest }: Common & { value: string; onChange: (iso: string) => void }) {
  const [text, type] = useTyped(value, isoToVn);
  const box = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const change = (t: string) => {
    const iso = t.trim() ? parseVnDate(t) : "";
    type(t, iso ?? "");
    box.current?.setCustomValidity(iso === null ? "Nhập ngày dạng dd/mm/yyyy, ví dụ 05/03/2027." : "");
    onChange(iso ?? "");
  };
  return (
    <div className={cn("relative", className)}>
      <Input
        {...rest}
        ref={box}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        disabled={disabled}
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => {
          const iso = parseVnDate(text);
          if (iso) type(isoToVn(iso), iso);
        }}
        className="bg-card pr-9"
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Chọn ngày trên lịch"
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
        onClick={() => {
          const p = picker.current;
          if (!p) return;
          p.value = value;
          try {
            p.showPicker();
          } catch {
            p.click();
          }
        }}
      >
        <CalendarDays className="size-4" />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute right-0 bottom-0 size-0 opacity-0"
        onChange={(e) => {
          if (!e.target.value) return;
          type(isoToVn(e.target.value), e.target.value);
          box.current?.setCustomValidity("");
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

/** Ô giờ: nhận 9, 9h, 9:30, 9h30, 0930; lưu dạng HH:mm. */
export function TimeInput({ value, onChange, className, ...rest }: Common & { value: string; onChange: (hhmm: string) => void }) {
  const [text, type] = useTyped(value, (v) => v);
  const box = useRef<HTMLInputElement>(null);
  return (
    <Input
      {...rest}
      ref={box}
      type="text"
      autoComplete="off"
      placeholder="08:00"
      value={text}
      onChange={(e) => {
        const t = e.target.value;
        const hm = t.trim() ? parseTime(t) : "";
        type(t, hm ?? "");
        box.current?.setCustomValidity(hm === null ? "Nhập giờ dạng 9:30 hoặc 9h30." : "");
        onChange(hm ?? "");
      }}
      onBlur={() => {
        const hm = parseTime(text);
        if (hm) type(hm, hm);
      }}
      className={cn("bg-card", className)}
    />
  );
}

/** Ngày + giờ; giá trị yyyy-mm-ddTHH:mm hoặc "" khi chưa đủ. */
export function DateTimeInput({ value, onChange, id, required, disabled, ...rest }: Common & { value: string; onChange: (v: string) => void }) {
  const [d, setD] = useState(value.slice(0, 10));
  const [t, setT] = useState(value.slice(11, 16));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value && value !== `${d}T${t}`) {
      setD(value.slice(0, 10));
      setT(value.slice(11, 16));
    }
  }
  const emit = (nd: string, nt: string) => onChange(nd && nt ? `${nd}T${nt}` : "");
  return (
    <div className="grid grid-cols-[1fr_6rem] gap-2">
      <DateInput {...rest} id={id} required={required} disabled={disabled} value={d} onChange={(x) => { setD(x); emit(x, t); }} />
      <TimeInput aria-label="Giờ" required={required} disabled={disabled} value={t} onChange={(x) => { setT(x); emit(d, x); }} />
    </div>
  );
}
