"use client";
import { CheckCircle2, CircleDashed, Copy, KeyRound, Lock, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/app/data-table";
import type { Field } from "@/components/app/fields";
import { FilterBar, Pick, Search, useDepartments, useFilters } from "@/components/app/filters";
import { FormDialog, list, str } from "@/components/app/form-dialog";
import { Load, Notice, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { Tag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { call, type Res, useApi } from "@/lib/client";
import { fmtDateTime, ROLE } from "@/lib/labels";
import type { listEmployees, listUsers } from "@/server/services/org";

type User = Res<typeof listUsers>[number];
type Link = { activationUrl: string; expiresAt: string };

export default function Users() {
  const me = useMe();
  const { all } = useDepartments();
  const [f, set] = useFilters({ q: "", role: "" });
  const [link, setLink] = useState<(Link & { name: string }) | null>(null);
  const res = useApi<{ items: User[] }>("/admin/users");
  const staff = useApi<Res<typeof listEmployees>>("/employees");
  const roleFields = (u?: User): Field[] => [
    { name: "roles", label: "Vai trò", type: "checks", required: true, value: u?.roles ?? [], options: Object.entries(ROLE).map(([value, label]) => ({ value, label })) },
    { name: "depts", label: "Bộ phận phụ trách", type: "checks", required: true, value: u?.scopes.map((s) => s.id) ?? [], options: all.map((d) => ({ value: d.id, label: d.name })), when: (v) => list(v.roles).includes("DEPARTMENT_MANAGER") },
  ];
  const roleBody = (v: Record<string, unknown>) => {
    const roles = list(v.roles as string[]);
    return { roles, departmentIds: roles.includes("DEPARTMENT_MANAGER") ? list(v.depts as string[]) : [] };
  };
  const free = (staff.data?.items ?? []).filter((e) => !e.hasAccount && e.employmentStatus !== "INACTIVE");
  return (
    <>
      <PageHeader title="Tài khoản" description="Người dùng tự đặt mật khẩu qua liên kết dùng một lần. Quản trị không biết và không đặt mật khẩu thay.">
        <FormDialog
          label="Tạo tài khoản"
          icon={<Plus />}
          variant="default"
          size="default"
          wide
          title="Tạo tài khoản"
          fields={[
            { name: "login", label: "Tên đăng nhập hoặc email", required: true },
            { name: "name", label: "Tên hiển thị", required: true },
            { name: "employee", label: "Gắn với hồ sơ nhân viên", type: "select", wide: true, value: "", options: [{ value: "", label: "Không gắn" }, ...free.map((e) => ({ value: e.id, label: `${e.employeeCode} – ${e.fullName} (${e.departmentName})` }))], hint: "Bắt buộc với vai trò Nhân viên." },
            ...roleFields(),
          ]}
          submit="Tạo tài khoản"
          done="Đã tạo tài khoản"
          onSubmit={async (v) => ({ ...(await call<Link>("POST", "/admin/users", { login: str(v.login), displayName: str(v.name), employeeId: str(v.employee) || null, ...roleBody(v) })), name: str(v.name) })}
          after={(r) => setLink(r as Link & { name: string })}
        />
      </PageHeader>
      <FilterBar>
        <Pick label="Vai trò" value={f.role} onChange={(role) => set({ role })} all="Tất cả" options={Object.entries(ROLE).map(([value, label]) => ({ value, label }))} />
        <Search value={f.q} onChange={(q) => set({ q })} placeholder="Tên hoặc tài khoản" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items.filter((u) => (!f.role || (u.roles as string[]).includes(f.role)) && `${u.login} ${u.displayName} ${u.employeeName ?? ""}`.toLowerCase().includes(f.q.toLowerCase()))}
              rowKey={(u) => u.id}
              empty="Không có tài khoản phù hợp"
              cols={[
                { key: "n", header: "Tài khoản", mobile: "title", sort: (u) => u.displayName, cell: (u) => <><span className="font-medium">{u.displayName}</span><span className="block text-xs font-normal text-muted-foreground">{u.login}{u.employeeCode ? ` · ${u.employeeCode}` : ""}</span></> },
                { key: "r", header: "Vai trò", cell: (u) => <>{u.roles.map((r) => ROLE[r]).join(", ")}{u.scopes.length > 0 && <span className="block text-xs text-muted-foreground">{u.scopes.map((s) => s.name).join(", ")}</span>}</> },
                { key: "s", header: "Trạng thái", cell: (u) => (!u.isActive ? <Tag tone="bad" icon={Lock}>Đã khóa</Tag> : u.activated ? <Tag tone="good" icon={CheckCircle2}>Đang dùng</Tag> : <Tag tone="wait" icon={CircleDashed}>{u.hasPendingLink ? "Chờ kích hoạt" : "Chưa kích hoạt, liên kết hết hạn"}</Tag>) },
                { key: "l", header: "Đăng nhập gần nhất", sort: (u) => u.lastLoginAt, cell: (u) => fmtDateTime(u.lastLoginAt) },
                {
                  key: "x", header: "Thao tác", mobile: "bare", cell: (u) => (
                    <div className="flex flex-wrap gap-2 lg:flex-nowrap">
                      {u.id !== me.id && <FormDialog label="Phân quyền" icon={<ShieldCheck />} title={`Phân quyền: ${u.displayName}`} description="Thay đổi có hiệu lực ngay ở lần thao tác tiếp theo và được ghi vào nhật ký." fields={roleFields(u)} done="Đã cập nhật quyền" onSubmit={(v) => call("POST", `/admin/users/${u.id}/roles`, roleBody(v))} />}
                      {u.isActive && <FormDialog label={u.activated ? "Mật khẩu" : "Cấp lại liên kết"} icon={<KeyRound />} title={`Cấp liên kết đặt mật khẩu cho ${u.displayName}`} description="Liên kết cũ (nếu có) sẽ hết hiệu lực. Mật khẩu hiện tại vẫn dùng được cho tới khi người dùng đặt mật khẩu mới." submit="Cấp liên kết" done={null} onSubmit={() => call("POST", `/admin/users/${u.id}/reset`)} after={(r) => setLink({ ...(r as Link), name: u.displayName })} />}
                      {u.id !== me.id && <FormDialog label={u.isActive ? "Khóa" : "Mở khóa"} icon={<Lock />} danger={u.isActive} title={u.isActive ? `Khóa tài khoản ${u.displayName}?` : `Mở khóa ${u.displayName}?`} description={u.isActive ? "Người dùng bị đăng xuất ngay. Dữ liệu cũ được giữ nguyên." : undefined} fields={[{ name: "reason", label: "Lý do", type: "textarea" }]} submit={u.isActive ? "Khóa tài khoản" : "Mở khóa"} done={u.isActive ? "Đã khóa tài khoản" : "Đã mở khóa"} onSubmit={(v) => call("PATCH", `/admin/users/${u.id}`, { isActive: !u.isActive, reason: str(v.reason) })} />}
                    </div>
                  ),
                },
              ]}
            />
          </Section>
        )}
      </Load>
      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Liên kết đặt mật khẩu của {link?.name}</DialogTitle>
            <DialogDescription>Gửi riêng cho đúng người. Liên kết dùng một lần, hết hạn lúc {fmtDateTime(link?.expiresAt)}.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={link?.activationUrl ?? ""} aria-label="Liên kết đặt mật khẩu" onFocus={(e) => e.target.select()} />
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  ? navigator.clipboard.writeText(link!.activationUrl).then(() => toast.success("Đã sao chép"), () => toast.error("Không sao chép được, hãy chọn và sao chép thủ công"))
                  : toast.error("Trình duyệt không hỗ trợ, hãy chọn và sao chép thủ công")
              }
            >
              <Copy /> Sao chép
            </Button>
          </div>
          <Notice tone="wait" className="mb-0">Liên kết chỉ hiện một lần tại đây.</Notice>
        </DialogContent>
      </Dialog>
    </>
  );
}
