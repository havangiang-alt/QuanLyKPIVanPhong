"use client";
import { Archive, ArchiveRestore, CheckCircle2, Pencil, Plus } from "lucide-react";
import { DataTable } from "@/components/app/data-table";
import { useDepartments } from "@/components/app/filters";
import { FormDialog, str } from "@/components/app/form-dialog";
import { PageHeader, Section } from "@/components/app/page";
import { Tag } from "@/components/app/status";
import { call, type Res, useApi } from "@/lib/client";
import type { listUsers } from "@/server/services/org";

const MODE: Record<string, string> = { PROPOSAL: "Nhân viên đề xuất", RECURRING: "Theo lịch định kỳ" };
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export default function Departments() {
  const { all } = useDepartments();
  const users = useApi<{ items: Res<typeof listUsers> }>("/admin/users");
  const leads = (id: string) => (users.data?.items ?? []).filter((u) => u.isActive && u.scopes.some((s) => s.id === id)).map((u) => u.displayName).join(", ");
  return (
    <>
      <PageHeader title="Bộ phận" description="Người phụ trách được gán tại màn hình Tài khoản.">
        <FormDialog label="Thêm bộ phận" icon={<Plus />} variant="default" size="default" title="Thêm bộ phận" fields={[{ name: "code", label: "Mã bộ phận", required: true, placeholder: "Ví dụ: KHO" }, { name: "name", label: "Tên bộ phận", required: true }, { name: "positions", label: "Chức danh (mỗi dòng một chức danh)", type: "textarea" }]} done="Đã thêm bộ phận" onSubmit={(v) => call("POST", "/departments", { code: str(v.code), name: str(v.name), positions: lines(str(v.positions)) })} />
      </PageHeader>
      <Section flush>
        <DataTable
          rows={all}
          rowKey={(d) => d.id}
          cols={[
            { key: "n", header: "Bộ phận", mobile: "title", sort: (d) => d.sortOrder, cell: (d) => <><span className="font-medium">{d.name}</span> <span className="text-muted-foreground">{d.code}</span></> },
            { key: "p", header: "Chức danh", cell: (d) => d.positions.join(", ") || "—" },
            { key: "m", header: "Lập kế hoạch tuần", cell: (d) => MODE[d.planningMode] },
            { key: "l", header: "Phụ trách", cell: (d) => leads(d.id) || <span className="text-muted-foreground">chưa gán</span> },
            { key: "s", header: "Trạng thái", cell: (d) => (d.isActive ? <Tag tone="good" icon={CheckCircle2}>Đang dùng</Tag> : <Tag icon={Archive}>Ngừng sử dụng</Tag>) },
            { key: "x", header: "Thao tác", mobile: "bare", cell: (d) => (
              <div className="flex flex-wrap gap-2">
                <FormDialog label="Sửa" icon={<Pencil />} title={`Sửa ${d.name}`} fields={[{ name: "name", label: "Tên bộ phận", required: true, value: d.name }, { name: "mode", label: "Lập kế hoạch tuần", type: "select", required: true, value: d.planningMode, options: Object.entries(MODE).map(([value, label]) => ({ value, label })) }, { name: "positions", label: "Chức danh (mỗi dòng một chức danh)", type: "textarea", rows: 6, value: d.positions.join("\n") }]} done="Đã cập nhật" onSubmit={(v) => call("PATCH", `/departments/${d.id}`, { name: str(v.name), planningMode: str(v.mode), positions: lines(str(v.positions)) })} />
                <FormDialog label={d.isActive ? "Ngừng sử dụng" : "Dùng lại"} icon={d.isActive ? <Archive /> : <ArchiveRestore />} danger={d.isActive} title={d.isActive ? `Ngừng sử dụng ${d.name}?` : `Dùng lại ${d.name}?`} description={d.isActive ? "Không giao việc mới cho bộ phận này. Dữ liệu cũ được giữ nguyên." : undefined} submit={d.isActive ? "Ngừng sử dụng" : "Dùng lại"} done="Đã cập nhật" onSubmit={() => call("PATCH", `/departments/${d.id}`, { isActive: !d.isActive })} />
              </div>
            ) },
          ]}
        />
      </Section>
    </>
  );
}
