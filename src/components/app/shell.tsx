"use client";
import {
  Bell, BookOpenCheck, Building2, CalendarClock, CalendarDays, CalendarRange, Car, ChartColumn, ClipboardCheck, ClipboardList, FileClock, FileSpreadsheet, Gauge, History, IdCard, Lightbulb, ListChecks, Megaphone, ListTodo, ReceiptText, SearchCheck, Users,
  LogOut, type LucideIcon, Menu, MessageSquareWarning, PanelLeftClose, PanelLeftOpen, Repeat2, Scale, ShieldAlert, Shuffle, SlidersHorizontal, Stamp, Target, UserCog, UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { act, call, type Res, useApi } from "@/lib/client";
import { fmtDateTime, ROLE } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { listNotifications } from "@/server/services/overview";
import { Notice } from "./page";
import { type Me, useMe } from "./session";
import { useTabBadge } from "./tab-badge";

interface Item { href: string; label: string; icon: LucideIcon; also?: string[] }
const groups = (me: Me): { title: string; items: Item[] }[] => {
  const lead = me.can.approve;
  const manage = me.can.manage || lead;
  const { admin, accounting } = me.can;
  const staff = !!me.employeeId;
  const out: { title: string; items: Item[] }[] = [];
  if (manage || admin || staff) out.push({ title: "", items: [{ href: "/dashboard", label: "Tổng quan", icon: Gauge }] });
  if (staff)
    out.push({
      title: "Cá nhân",
      items: [
        ...(manage ? [] : [{ href: "/week", label: "Công việc tuần", icon: CalendarDays }]),
        { href: "/my/tasks", label: "Việc của tôi", icon: ListTodo },
        ...(me.employeeId && !manage ? [{ href: "/proposals", label: "Đề xuất của tôi", icon: Lightbulb }] : []),
        { href: "/my/kpi", label: "KPI của tôi", icon: ChartColumn },
        { href: "/my/appeals", label: "Khiếu nại của tôi", icon: MessageSquareWarning },
      ],
    });
  if (manage)
    out.push({
      title: "Giao việc và nghiệm thu",
      items: [
        { href: "/week", label: "Công việc tuần", icon: CalendarDays },
        { href: "/work-plans", label: "Kế hoạch tuần", icon: CalendarRange },
        { href: "/proposals", label: "Đề xuất của nhân viên", icon: Lightbulb },
        { href: "/workload", label: "Điều phối tải việc", icon: Users },
        { href: "/tasks", label: "Danh sách công việc", icon: ClipboardList },
        { href: "/work-templates", label: "Lịch việc lặp lại", icon: Repeat2 },
        { href: "/reviews/queue", label: "Chờ nghiệm thu", icon: ClipboardCheck },
        { href: "/reviews/spot-check", label: "Kiểm tra ngẫu nhiên", icon: Shuffle },
        { href: "/appeals/manage", label: "Xử lý khiếu nại", icon: Scale },
      ],
    });
  if (manage || staff)
    out.push({
      title: "Vận hành",
      items: [
        { href: "/shifts", label: "Lịch ca, bàn giao", icon: CalendarClock },
        { href: "/vehicles", label: "Lịch xe", icon: Car },
        { href: "/quality", label: "Kiểm tra chất lượng", icon: SearchCheck },
      ],
    });
  if (manage)
    out.push({
      title: "KPI tháng",
      items: [
        { href: "/monthly/department", label: "Bảng KPI nhóm", icon: FileSpreadsheet },
        ...(lead ? [{ href: "/monthly/approval", label: "Phê duyệt và khóa", icon: Stamp, also: ["/monthly/reports"] }] : []),
        { href: "/accounting", label: "Báo cáo chính thức", icon: ReceiptText },
        { href: "/exceptions", label: "Ngoại lệ, điều chỉnh", icon: ShieldAlert },
        { href: "/admin/kpi-targets", label: "Điểm KPI tối thiểu", icon: Target },
        { href: "/reports", label: "Báo cáo", icon: ChartColumn },
      ],
    });
  else if (accounting) out.push({ title: "Kế toán", items: [{ href: "/accounting", label: "Báo cáo chính thức", icon: ReceiptText }] });
  if (manage || admin || staff)
    out.push({
      title: "Tra cứu",
      items: [
        { href: "/catalog", label: "Danh mục công việc", icon: BookOpenCheck },
        ...(manage || staff ? [{ href: "/history", label: "Lịch sử công việc", icon: History }] : []),
        ...(manage ? [{ href: "/admin/kpi-settings", label: "Cấu hình KPI", icon: SlidersHorizontal }] : []),
        ...(manage || admin ? [{ href: "/admin/audit-log", label: "Nhật ký thao tác", icon: FileClock }] : []),
        ...(manage || admin ? [{ href: "/admin/employees", label: "Nhân sự", icon: IdCard }] : []),
      ],
    });
  if (lead || admin || me.can.head)
    out.push({
      title: "Quản trị",
      items: [
        { href: "/setup/checklist", label: "Điều kiện vận hành", icon: ListChecks },
        { href: "/admin/announcements", label: "Gửi thông báo", icon: Megaphone },
        ...(admin
          ? [
              { href: "/admin/users", label: "Tài khoản", icon: UserCog },
              { href: "/admin/departments", label: "Nhóm công việc", icon: Building2 },
            ]
          : []),
      ],
    });
  return out;
};

/** Báo sớm khi mở đường dẫn ngoài quyền. Quyền thật vẫn do từng API kiểm tra. */
function Guard({ children }: { children: ReactNode }) {
  const me = useMe();
  const path = usePathname();
  const hrefs = (m: Me) => groups(m).flatMap((g) => g.items.map((i) => i.href));
  const mine = new Set(hrefs(me));
  const all = hrefs({ ...me, employeeId: me.employeeId ?? "-", planningMode: "PROPOSAL", can: { approve: true, manage: true, admin: true, head: true, accounting: true } });
  if (!all.some((h) => !mine.has(h) && (path === h || path.startsWith(`${h}/`)))) return children;
  return <Notice tone="bad" title="Không có quyền xem">Tài khoản của anh/chị không có quyền mở màn hình này. Chọn chức năng khác trong menu.</Notice>;
}

function Nav({ slim, onPick }: { slim?: boolean; onPick?: () => void }) {
  const me = useMe();
  const path = usePathname();
  const active = (i: Item) => path === i.href || path.startsWith(`${i.href}/`) || !!i.also?.some((a) => path.startsWith(a));
  return (
    <nav aria-label="Chức năng" className="space-y-4 px-2 py-3">
      {groups(me).map((g) => (
        <div key={g.title}>
          {g.title && !slim && <p className="px-2.5 pb-1 text-xs text-sidebar-foreground/65">{g.title}</p>}
          {g.title && slim && <hr className="mx-2 mb-2 border-sidebar-foreground/20" />}
          <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.href}>
                <Link
                  href={i.href}
                  onClick={onPick}
                  title={slim ? i.label : undefined}
                  aria-label={slim ? i.label : undefined}
                  aria-current={active(i) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sidebar-foreground outline-none hover:bg-sidebar-active focus-visible:ring-2 focus-visible:ring-white/60",
                    active(i) && "bg-sidebar-active font-medium text-white",
                    slim && "justify-center",
                  )}
                >
                  <i.icon aria-hidden className="size-4 shrink-0" />
                  {!slim && i.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Bells() {
  const { data, mutate } = useApi<Res<typeof listNotifications>>("/notifications", { refreshInterval: 60_000 });
  useTabBadge(data?.unread ?? 0);
  const confirm = async (id: string) => {
    await act(() => call("POST", "/notifications/confirm", { id }), "Đã xác nhận");
    await mutate();
  };
  const read = async (ids?: string[]) => {
    await call("POST", "/notifications/read", ids ? { ids } : {}).catch(() => null);
    await mutate();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Thông báo${data?.unread ? `, ${data.unread} chưa đọc` : ""}`} className="relative">
          <Bell />
          {!!data?.toConfirm && <span className="absolute bottom-1 right-1 size-2 rounded-full bg-destructive" title={`${data.toConfirm} thông báo cần xác nhận`} />}
          {!!data?.unread && <span className="absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">{data.unread > 99 ? "99+" : data.unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))]">
        <div className="flex items-center justify-between">
          <DropdownMenuLabel>Thông báo</DropdownMenuLabel>
          {!!data?.unread && <Button variant="link" size="sm" onClick={() => read()}>Đánh dấu đã đọc</Button>}
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-[60dvh] overflow-y-auto">
          {!data?.items.length && <p className="px-3 py-6 text-center text-muted-foreground">Chưa có thông báo</p>}
          {data?.items.map((n) => (
            <DropdownMenuItem key={n.id} asChild className="items-start py-2.5">
              <Link href={n.targetUrl ?? "#"} onClick={() => !n.readAt && void read([n.id])}>
                <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-ring")} />
                <span className="min-w-0">
                  <span className={cn("block", !n.readAt && "font-medium")}>{n.title}{!n.readAt && <span className="sr-only"> (chưa đọc)</span>}</span>
                  {n.body && <span className="block break-words whitespace-pre-line text-muted-foreground">{n.body}</span>}
                  <span className="block text-xs text-muted-foreground">{fmtDateTime(n.createdAt)}{n.confirmedAt ? ", đã xác nhận" : ""}</span>
                  {n.requiresConfirm && !n.confirmedAt && (
                    <Button
                      size="sm"
                      variant={n.priority === "URGENT" ? "destructive" : "outline"}
                      className="mt-1.5"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void confirm(n.id);
                      }}
                    >
                      Xác nhận đã nắm
                    </Button>
                  )}
                </span>
              </Link>
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const KEY = "kpi.sidebar";
const subscribe = (f: () => void) => {
  window.addEventListener(KEY, f);
  return () => window.removeEventListener(KEY, f);
};

export function Shell({ children }: { children: ReactNode }) {
  const me = useMe();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const slim = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) === "1", () => false);
  const toggle = () => {
    localStorage.setItem(KEY, slim ? "0" : "1");
    window.dispatchEvent(new Event(KEY));
  };
  const logout = async () => {
    await call("POST", "/auth/logout").catch(() => null);
    location.assign("/login");
  };
  const brand = <span className="text-[13px] leading-tight font-semibold text-white">ỨNG DỤNG QUẢN LÝ KPI<br />KHỐI VĂN PHÒNG</span>;
  const bottom: Item[] = me.employeeId
    ? [
        { href: "/week", label: "Tuần này", icon: CalendarDays },
        { href: "/my/tasks", label: "Việc", icon: ListTodo },
        { href: "/my/kpi", label: "KPI", icon: ChartColumn },
        ...(me.can.manage ? [{ href: "/reviews/queue", label: "Nghiệm thu", icon: ClipboardCheck }] : []),
        { href: "/shifts", label: "Ca trực", icon: CalendarClock },
      ]
    : [];
  return (
    <div className="flex min-h-dvh">
      <a href="#noi-dung" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">Bỏ qua menu</a>
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col bg-sidebar lg:flex print:hidden", slim ? "w-16" : "w-60")}>
        <div className={cn("flex h-14 items-center border-b border-white/10", slim ? "justify-center" : "justify-between pr-2 pl-4")}>
          {!slim && brand}
          <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label={slim ? "Mở rộng menu" : "Thu gọn menu"} className="text-sidebar-foreground hover:bg-sidebar-active hover:text-white">
            {slim ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto"><Nav slim={slim} /></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 md:px-6 print:hidden">
          <Sheet open={menu} onOpenChange={setMenu}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Mở menu"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 gap-0 overflow-y-auto border-0 bg-sidebar p-0 text-white" aria-describedby={undefined}>
              <SheetTitle className="flex h-14 items-center border-b border-white/10 px-4 text-base">{brand}</SheetTitle>
              <Nav onPick={() => setMenu(false)} />
            </SheetContent>
          </Sheet>
          <p className="min-w-0 flex-1 truncate text-muted-foreground">{me.can.approve ? "Toàn công ty" : me.can.head ? "7 nhóm thuộc Trưởng phòng Hành chính" : me.scopes.length ? me.scopes.map((s) => s.name).join(", ") : ""}</p>
          <Bells />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="max-w-52 px-2">
                <UserRound />
                <span className="hidden truncate sm:inline">{me.displayName}</span>
                <span className="sr-only sm:hidden">Tài khoản</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>
                <span className="block">{me.displayName}</span>
                <span className="block text-xs font-normal text-muted-foreground">{me.roles.map((r) => ROLE[r]).join(", ")}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link href="/settings/profile"><UserRound /> Hồ sơ và mật khẩu</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void logout()}><LogOut /> Đăng xuất</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main id="noi-dung" className={cn("mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 md:px-6 md:py-6 print:p-0", bottom.length && "pb-24 lg:pb-6")}><Guard>{children}</Guard></main>
        {bottom.length > 0 && (
          <nav aria-label="Truy cập nhanh" className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
            {bottom.map((i) => {
              const on = path.startsWith(i.href);
              return (
                <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cn("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs", on ? "font-semibold text-primary" : "text-muted-foreground")}>
                  <i.icon aria-hidden className="size-5" />
                  {i.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
