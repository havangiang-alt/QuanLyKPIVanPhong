"use client";
import { AlertTriangle, ChevronLeft, ChevronRight, CircleAlert, Info, type LucideIcon, RefreshCw, SearchX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { type ApiError, errorText } from "@/lib/client";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, back, children }: { title: ReactNode; description?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-3xl">
        {back && (
          <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-sm text-primary hover:underline">
            <ChevronLeft aria-hidden className="size-4" />
            {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold md:text-2xl">{title}</h1>
        {description && <div className="mt-1 text-muted-foreground">{description}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 print:hidden">{children}</div>}
    </header>
  );
}

export function Section({ title, description, actions, children, className, flush }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("mb-5 rounded-lg border bg-card", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "wait" | "bad" | "good"; title?: ReactNode; children?: ReactNode; className?: string }) {
  const Icon: LucideIcon = tone === "info" || tone === "good" ? Info : tone === "wait" ? AlertTriangle : CircleAlert;
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn(`tone-${tone} mb-4 flex gap-2.5 rounded-md px-3.5 py-3`, className)}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
    <SearchX aria-hidden className="size-7 text-muted-foreground" />
    <p className="font-medium">{title}</p>
    {children && <div className="max-w-md text-muted-foreground">{children}</div>}
  </div>
);

/** Bọc một lần nạp dữ liệu: đang tải, lỗi (có nút thử lại) và dữ liệu. */
export function Load<T>({ res, children }: { res: { data?: T; error?: ApiError; isLoading: boolean; mutate: () => unknown }; children: (d: T) => ReactNode }) {
  if (res.error && !(res.data && res.error.status === 0))
    return (
      <Notice tone="bad" title={res.error.status === 403 ? "Không có quyền xem" : res.error.status === 404 ? "Không tìm thấy" : "Không tải được dữ liệu"}>
        <p>{errorText(res.error)}</p>
        {res.error.status !== 403 && res.error.status !== 404 && (
          <Button size="sm" variant="outline" className="mt-2" onClick={() => res.mutate()}>
            <RefreshCw /> Thử lại
          </Button>
        )}
      </Notice>
    );
  if (!res.data)
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Đang tải">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  return <div className={res.isLoading ? "opacity-60 transition-opacity" : undefined}>{children(res.data)}</div>;
}

/** Danh sách nhãn – giá trị */
export function Facts({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 break-words whitespace-pre-line">{v === null || v === undefined || v === "" ? "—" : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: "bad" | "wait" }) {
  const body = (
    <>
      <div className="text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className={cn("mt-1 text-xs", tone ? `tone-${tone} w-fit rounded px-1.5 py-0.5` : "text-muted-foreground")}>{hint}</div>}
    </>
  );
  const cls = "block rounded-lg border bg-card p-4";
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors hover:border-ring hover:bg-accent/40")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return total ? <p className="px-4 py-2.5 text-xs text-muted-foreground">{total} mục</p> : null;
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs text-muted-foreground print:hidden">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} trong {total} mục
      </span>
      <span className="flex items-center gap-1">
        <Button size="icon-sm" variant="outline" aria-label="Trang trước" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
        <span className="px-1">Trang {page}/{pages}</span>
        <Button size="icon-sm" variant="outline" aria-label="Trang sau" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
      </span>
    </nav>
  );
}
