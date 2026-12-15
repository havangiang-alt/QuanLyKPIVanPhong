"use client";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Empty, Pager } from "./page";

export interface Col<T> {
  key: string;
  header: string;
  cell: (r: T) => ReactNode;
  /** Giá trị để sắp xếp; bỏ trống = không sắp xếp được */
  sort?: (r: T) => string | number | null | undefined;
  num?: boolean;
  /** Trên điện thoại: "title" là tiêu đề thẻ, "hide" ẩn đi */
  mobile?: "title" | "hide" | "bare";
  className?: string;
}

/** Bảng có sắp xếp và phân trang; trên điện thoại hiển thị dạng thẻ thay vì ép bảng rộng. */
export function DataTable<T>({ cols, rows, rowKey, empty = "Chưa có dữ liệu", emptyHint, pageSize = 25, footer, server, caption }: {
  cols: Col<T>[];
  rows: T[];
  rowKey: (r: T) => string;
  empty?: string;
  emptyHint?: ReactNode;
  pageSize?: number;
  footer?: ReactNode;
  /** Phân trang phía máy chủ */
  server?: { page: number; total: number; pageSize: number; onPage: (p: number) => void };
  caption?: string;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(1);
  const sorted = useMemo(() => {
    const get = cols.find((c) => c.key === sort?.key)?.sort;
    if (!get || !sort) return rows;
    return [...rows].sort((a, b) => {
      const [x, y] = [get(a), get(b)];
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return sort.dir * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "vi", { numeric: true }));
    });
  }, [rows, sort, cols]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages);
  const view = server ? sorted : sorted.slice((current - 1) * pageSize, current * pageSize);
  if (!rows.length) return <Empty title={empty}>{emptyHint}</Empty>;
  const title = cols.find((c) => c.mobile === "title") ?? cols[0]!;
  return (
    <div>
      <div className="hidden md:block print:block">
        <Table>
          {caption && <caption className="sr-only">{caption}</caption>}
          <TableHeader>
            <TableRow>
              {cols.map((c) => (
                <TableHead
                  key={c.key}
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                  className={cn("h-9 px-3 text-xs text-muted-foreground", c.num && "text-right")}
                >
                  {c.sort ? (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => (s?.key !== c.key ? { key: c.key, dir: 1 } : s.dir === 1 ? { key: c.key, dir: -1 } : null))}>
                      {c.header}
                      {sort?.key === c.key ? sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.map((r) => (
              <TableRow key={rowKey(r)}>
                {cols.map((c) => (
                  <TableCell key={c.key} className={cn("px-3 py-2.5 align-top whitespace-normal", c.num && "num", c.className)}>
                    {c.cell(r)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          {footer && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={cols.length} className="px-3 py-2.5 font-normal whitespace-normal">{footer}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
      <ul className="divide-y md:hidden print:hidden">
        {view.map((r) => (
          <li key={rowKey(r)} className="space-y-2 px-4 py-3.5">
            <div className="font-medium">{title.cell(r)}</div>
            <dl className="grid grid-cols-[minmax(6.5rem,auto)_1fr] gap-x-3 gap-y-1.5">
              {cols.filter((c) => c !== title && c.mobile !== "hide").map((c) => {
                const v = c.cell(r);
                if (v === null || v === undefined || v === false) return null;
                return c.mobile === "bare" ? (
                  <dd key={c.key} className="col-span-2 pt-1">{v}</dd>
                ) : (
                  <div key={c.key} className="contents">
                    <dt className="text-muted-foreground">{c.header}</dt>
                    <dd className="min-w-0 break-words">{v}</dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
        {footer && <li className="bg-muted/50 px-4 py-3">{footer}</li>}
      </ul>
      <div className="border-t empty:hidden">
        <Pager page={server?.page ?? current} pageSize={server?.pageSize ?? pageSize} total={server?.total ?? rows.length} onPage={server?.onPage ?? setPage} />
      </div>
    </div>
  );
}
