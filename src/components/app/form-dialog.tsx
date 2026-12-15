"use client";
import { type ComponentProps, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { errorText, refreshAll } from "@/lib/client";
import { cn } from "@/lib/utils";
import { type Field, FieldInput, initialValues, type Value } from "./fields";
import { Notice } from "./page";

export type Values = Record<string, Value>;
export const str = (v: Value | undefined) => (typeof v === "string" ? v : "");
export const list = (v: Value | undefined) => (Array.isArray(v) ? v : []);

/** Hộp thoại cho thao tác ngắn: nhập thông tin/lý do, gửi, báo lỗi ngay trong hộp thoại. */
export function FormDialog({ label, icon, title, description, fields = [], submit = "Lưu", done, onSubmit, after, variant = "outline", size = "sm", danger, wide, disabled, children, className }: {
  label: ReactNode;
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  fields?: Field[];
  submit?: string;
  /** Thông báo sau khi thành công */
  done?: string | null;
  onSubmit: (v: Values) => Promise<unknown>;
  after?: (r: unknown) => void;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  danger?: boolean;
  wide?: boolean;
  disabled?: boolean;
  children?: (v: Values) => ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (o: boolean) => {
    if (busy) return;
    if (o) {
      setValues(initialValues(fields));
      setError(null);
    }
    setOpen(o);
  };
  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button variant={variant} size={size} disabled={disabled} className={className}>
          {icon}
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className={cn(wide && "sm:max-w-2xl")} {...(description ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription asChild><div>{description}</div></DialogDescription>}
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const r = await onSubmit(values);
              setOpen(false);
              if (done !== null) toast.success(done ?? "Đã lưu");
              await refreshAll();
              after?.(r);
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className={cn("grid gap-4", wide && "sm:grid-cols-2")}>
            {fields.filter((f) => !f.when || f.when(values)).map((f) => (
              <FieldInput key={f.name} f={{ ...f, wide: f.wide ?? (f.type === "textarea" || f.type === "checks") }} value={values[f.name] ?? ""} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />
            ))}
          </div>
          {children?.(values)}
          {error && <Notice tone="bad" className="mb-0">{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => toggle(false)} disabled={busy}>Đóng</Button>
            <Button type="submit" variant={danger ? "destructive" : "default"} disabled={busy}>{busy ? "Đang xử lý…" : submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
