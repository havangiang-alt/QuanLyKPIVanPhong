"use client";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { fmtKpi, fmtMonth, fmtNum } from "@/lib/labels";

/** Thanh tiến độ so với mục tiêu: phần đã giao trên nền mục tiêu; vượt mục tiêu thì có vạch mốc 100%. */
export function Meter({ value, max, label }: { value: string | number; max: string | number | null; label: string }) {
  const [v, m] = [Number(value), Number(max ?? 0)];
  if (!m) return null;
  const pct = (v / m) * 100;
  const over = pct > 100;
  const scale = over ? 100 / pct : 1;
  return (
    <div role="img" aria-label={label} title={label} className="relative h-2 w-full min-w-24 overflow-hidden rounded-full" style={{ background: "var(--viz-track)" }}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: "var(--viz-1)" }} />
      {over && <span aria-hidden className="absolute inset-y-0 w-0.5 bg-card" style={{ left: `${scale * 100}%` }} />}
    </div>
  );
}

export interface TrendPoint { month: string; value: number; note?: string }
export interface RefLine { value: number; label: string }

/** Đường xu hướng một chuỗi, có mốc ngưỡng, dò theo tháng bằng chuột, chạm hoặc phím mũi tên. */
export function TrendLine({ points, refs = [], height = 210, name }: { points: TrendPoint[]; refs?: RefLine[]; height?: number; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pad = { t: 22, r: refs.length ? 74 : 44, b: 26, l: 36 };
  const vals = [...points.map((p) => p.value), ...refs.map((r) => r.value)];
  const lo = Math.max(0, Math.floor((Math.min(...vals, 100) - 5) / 20) * 20);
  const hi = Math.max(lo + 40, Math.ceil((Math.max(...vals, 100) + 3) / 20) * 20);
  const iw = Math.max(1, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;
  const ticks = Array.from({ length: Math.round((hi - lo) / 20) + 1 }, (_, i) => lo + i * 20);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - pad.l;
    setAt(Math.max(0, Math.min(points.length - 1, Math.round((px / iw) * (points.length - 1)))) || 0);
  };
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    setAt((a) => Math.max(0, Math.min(points.length - 1, (a ?? points.length - 1) + d)));
  };
  const last = points.length - 1;
  const p = at === null ? null : points[at];
  const step = Math.ceil(points.length / Math.max(1, Math.floor(iw / 62)));
  return (
    <div>
      <div ref={box} className="relative" style={{ height }}>
        {w > 0 && points.length > 0 && (
          <svg width={w} height={height} tabIndex={0} role="img" aria-label={`${name}: ${points.map((q) => `${fmtMonth(q.month)} ${fmtKpi(q.value)}%`).join("; ")}`} onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)} className="block touch-pan-y rounded outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} stroke={t === lo ? "var(--viz-axis)" : "var(--viz-grid)"} />
                <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--viz-ink)" style={{ fontVariantNumeric: "tabular-nums" }}>{t}</text>
              </g>
            ))}
            {refs.map((r) => (
              <g key={r.label}>
                <line x1={pad.l} x2={pad.l + iw} y1={y(r.value)} y2={y(r.value)} stroke="var(--viz-ink)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={pad.l + iw + 6} y={y(r.value) + 4} fontSize={11} fill="var(--viz-ink)">{r.label}</text>
              </g>
            ))}
            {points.map((q, i) => ((last - i) % step === 0 ? <text key={q.month} x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill="var(--viz-ink)">{fmtMonth(q.month)}</text> : null))}
            {p && <line x1={x(at!)} x2={x(at!)} y1={pad.t} y2={pad.t + ih} stroke="var(--viz-axis)" />}
            <polyline points={points.map((q, i) => `${x(i)},${y(q.value)}`).join(" ")} fill="none" stroke="var(--viz-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((q, i) => (i === last || i === at || points.length <= 6 ? <circle key={q.month} cx={x(i)} cy={y(q.value)} r={4.5} fill="var(--viz-1)" stroke="var(--card)" strokeWidth={2} /> : null))}
            {at === null && <text x={x(last)} y={y(points[last]!.value) - 10} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--foreground)">{fmtKpi(points[last]!.value)}%</text>}
          </svg>
        )}
        {p && (
          <div className="pointer-events-none absolute top-0 rounded-md border bg-popover px-2.5 py-1.5 shadow-md" style={x(at!) > w / 2 ? { right: w - x(at!) + 10 } : { left: x(at!) + 10 }}>
            <p className="font-semibold">{fmtKpi(p.value)}%</p>
            <p className="text-xs text-muted-foreground">Tháng {fmtMonth(p.month)}{p.note ? ` · ${p.note}` : ""}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export const pctOf = (v: string, t: string | null) => (t && Number(t) ? `${fmtNum(Math.floor((Number(v) / Number(t)) * 1000) / 10)}%` : "—");
