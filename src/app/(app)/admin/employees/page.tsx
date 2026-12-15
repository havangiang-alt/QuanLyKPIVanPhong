"use client";
import { Archive, FileDown, Pencil, Plus } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import type { Field } from "@/components/app/fields";
import { DeptPick, FilterBar, Pick, Search, useDepartments, useFilters } from "@/components/app/filters";
import { FormDialog, str, type Values } from "@/components/app/form-dialog";
import { ImportEmployees } from "@/components/app/import-employees";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { EmploymentTag } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { call, download, qs, type Res, useApi } from "@/lib/client";
import { EMPLOYMENT, fmtDate } from "@/lib/labels";
import type { listEmployees } from "@/server/services/org";

type Employee = Res<typeof listEmployees>["items"][number];

export default function Employees() {
  const me = useMe();
  const { all } = useDepartments();
  const [f, set] = useFilters({ dept: "", status: "", q: "" });
  const query = qs({ departmentId: f.dept, status: f.status, q: f.q });
  const res = useApi<Res<typeof listEmployees>>(`/employees${query}`);
  const fields = (e?: Employee): Field[] => [
    ...(e ? [] : [{ name: "employeeCode", label: "Mã nhân viên", required: true } as Field]),
    { name: "fullName", label: "Họ tên", required: true, value: e?.fullName ?? "" },
    { name: "departmentId", label: "Bộ phận", type: "select", required: true, value: e?.departmentId ?? f.dept, options: all.filter((d) => d.isActive || d.id === e?.departmentId).map((d) => ({ value: d.id, label: d.name })) },
    { name: "jobTitle", label: "Chức danh", required: true, value: e?.jobTitle ?? "" },
    { name: "birthDate", label: "Ngày sinh", type: "date", value: e?.birthDate ?? "", hint: "Để trống nếu chưa có thông tin." },
    { name: "phone", label: "Số điện thoại", value: e?.phone ?? "" },
    { name: "email", label: "Email", value: e?.email ?? "" },
    { name: "employmentStatus", label: "Trạng thái", type: "select", required: true, value: e?.employmentStatus ?? "ACTIVE", options: Object.entries(EMPLOYMENT).map(([value, label]) => ({ value, label })) },
  ];
  const body = (v: Values) => ({ fullName: str(v.fullName), departmentId: str(v.departmentId), jobTitle: str(v.jobTitle), birthDate: str(v.birthDate), phone: str(v.phone), email: str(v.email), employmentStatus: str(v.employmentStatus) });
  return (
    <>
      <PageHeader title="Nhân sự" description={me.can.admin ? "Ngừng hoạt động sẽ khóa tài khoản liên quan, dữ liệu KPI cũ vẫn giữ nguyên." : undefined}>
        <Button variant="outline" onClick={() => download(`/employees/export${query}`)}><FileDown /> Xuất CSV</Button>
        {me.can.admin && (
          <>
            <ImportEmployees />
            <FormDialog label="Thêm nhân viên" icon={<Plus />} variant="default" size="default" wide title="Thêm nhân viên" fields={fields()} submit="Thêm" done="Đã thêm nhân viên" onSubmit={(v) => call("POST", "/employees", { employeeCode: str(v.employeeCode), ...body(v) })} />
          </>
        )}
      </PageHeader>
      <FilterBar>
        <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" />
        <Pick label="Trạng thái" value={f.status} onChange={(status) => set({ status })} all="Tất cả" options={Object.entries(EMPLOYMENT).map(([value, label]) => ({ value, label }))} />
        <Search value={f.q} onChange={(q) => set({ q })} placeholder="Mã hoặc họ tên" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(e) => e.id}
              empty="Không có nhân viên phù hợp"
              cols={[
                { key: "c", header: "Mã", sort: (e) => e.employeeCode, cell: (e) => <span className="whitespace-nowrap">{e.employeeCode}</span> },
                { key: "n", header: "Họ tên", mobile: "title", sort: (e) => e.fullName, cell: (e) => <span className="font-medium">{e.fullName}</span> },
                { key: "d", header: "Bộ phận", sort: (e) => e.departmentName, cell: (e) => <>{e.departmentName}<span className="block text-xs text-muted-foreground">{e.jobTitle}</span></> },
                { key: "b", header: "Ngày sinh", cell: (e) => (e.birthDate ? fmtDate(e.birthDate) : <span className="text-muted-foreground">chưa có</span>) },
                { key: "p", header: "Liên hệ", cell: (e) => <>{e.phone ?? "—"}{e.email && <span className="block text-xs text-muted-foreground">{e.email}</span>}</> },
                { key: "a", header: "Tài khoản", cell: (e) => (e.hasAccount ? "Đã có" : "Chưa có") },
                { key: "s", header: "Trạng thái", cell: (e) => <EmploymentTag value={e.employmentStatus} /> },
                ...(me.can.admin
                  ? [{
                      key: "x", header: "Thao tác", mobile: "bare" as const, cell: (e: Employee) => (
                        <div className="flex flex-wrap gap-2 xl:flex-nowrap">
                          <FormDialog label="Sửa" icon={<Pencil />} wide title={`${e.employeeCode} – ${e.fullName}`} fields={[...fields(e), { name: "reason", label: "Lý do thay đổi", type: "textarea", hint: "Bắt buộc khi chuyển bộ phận." }]} done="Đã cập nhật" onSubmit={(v) => call("PATCH", `/employees/${e.id}`, { ...body(v), reason: str(v.reason) })} />
                          {e.employmentStatus !== "INACTIVE" && <FormDialog label="Ngừng hoạt động" icon={<Archive />} danger title={`Ngừng hoạt động ${e.fullName}?`} description="Tài khoản đăng nhập liên quan sẽ bị khóa. Lịch sử công việc và KPI được giữ nguyên." submit="Ngừng hoạt động" done="Đã ngừng hoạt động" onSubmit={() => call("DELETE", `/employees/${e.id}`)} />}
                        </div>
                      ),
                    }]
                  : []),
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
