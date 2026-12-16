"use client";
import { type ReactNode, useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { DateInput, DateTimeInput, TimeInput } from "./date-input";

export type Option = { value: string; label: string; disabled?: boolean };
export type Value = string | boolean | string[];

export interface Field {
  name: string;
  label: string;
  /** date: dd/mm/yyyy (giá trị yyyy-mm-dd); time: HH:mm; datetime-local: yyyy-mm-ddTHH:mm */
  type?: "text" | "textarea" | "select" | "number" | "date" | "time" | "month" | "datetime-local" | "checkbox" | "checks" | "password";
  options?: Option[];
  required?: boolean;
  hint?: ReactNode;
  placeholder?: string;
  value?: Value;
  rows?: number;
  disabled?: boolean;
  wide?: boolean;
  autoComplete?: string;
  /** Chỉ hiện khi điều kiện đúng */
  when?: (v: Record<string, Value>) => boolean;
}

export function FieldInput({ f, value, onChange }: { f: Field; value: Value; onChange: (v: Value) => void }) {
  const id = useId();
  const hint = f.hint ? <p id={`${id}-h`} className="text-xs text-muted-foreground">{f.hint}</p> : null;
  if (f.type === "checkbox")
    return (
      <div className={cn("space-y-1", f.wide && "sm:col-span-2")}>
        <div className="flex items-start gap-2">
          <Checkbox id={id} checked={value === true} onCheckedChange={(c) => onChange(c === true)} disabled={f.disabled} className="mt-0.5" />
          <Label htmlFor={id} className="leading-snug font-normal">{f.label}</Label>
        </div>
        {hint}
      </div>
    );
  const common = { id, "aria-describedby": f.hint ? `${id}-h` : undefined, required: f.required, disabled: f.disabled, placeholder: f.placeholder, name: f.name };
  const label = (
    <>
      {f.label}
      {f.required ? <span aria-hidden className="text-destructive"> *</span> : null}
    </>
  );
  if (f.type === "checks") {
    const list = Array.isArray(value) ? value : [];
    return (
      <fieldset className={cn("space-y-2", f.wide && "sm:col-span-2")}>
        <legend className="mb-1 font-medium">{label}</legend>
        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {f.options?.map((o) => (
            <label key={o.value} className={cn("flex items-start gap-2", o.disabled && "opacity-50")}>
              <Checkbox checked={list.includes(o.value)} disabled={o.disabled || f.disabled} onCheckedChange={(c) => onChange(c === true ? [...list, o.value] : list.filter((x) => x !== o.value))} className="mt-0.5" />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
        {hint}
      </fieldset>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <div className={cn("min-w-0 space-y-1.5", f.wide && "sm:col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      {f.type === "textarea" ? (
        <Textarea {...common} rows={f.rows ?? 3} value={text} onChange={(e) => onChange(e.target.value)} className="bg-card" />
      ) : f.type === "select" ? (
        <div className="[&>div]:w-full">
          <NativeSelect {...common} value={text} onChange={(e) => onChange(e.target.value)} className="w-full bg-card">
            {!f.options?.some((o) => o.value === "") && <NativeSelectOption value="" disabled={f.required}>— Chọn —</NativeSelectOption>}
            {f.options?.map((o) => (
              <NativeSelectOption key={o.value} value={o.value} disabled={o.disabled}>{o.label}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : f.type === "date" ? (
        <DateInput {...common} value={text} onChange={onChange} />
      ) : f.type === "time" ? (
        <TimeInput {...common} value={text} onChange={onChange} />
      ) : f.type === "datetime-local" ? (
        <DateTimeInput {...common} value={text} onChange={onChange} />
      ) : (
        <Input {...common} autoComplete={f.autoComplete ?? "off"} type={f.type === "number" ? "text" : (f.type ?? "text")} inputMode={f.type === "number" ? "decimal" : undefined} value={text} onChange={(e) => onChange(e.target.value)} className="bg-card" />
      )}
      {hint}
    </div>
  );
}

export const initialValues = (fields: Field[]): Record<string, Value> =>
  Object.fromEntries(fields.map((f) => [f.name, f.value ?? (f.type === "checkbox" ? false : f.type === "checks" ? [] : "")]));
