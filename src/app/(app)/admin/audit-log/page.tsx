"use client";
import { DataTable } from "@/components/app/data-table";
import { DeptPick, FilterBar, Labeled, Pick, Search, useFilters } from "@/components/app/filters";
import { Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { Input } from "@/components/ui/input";
import { qs, type Res, useApi } from "@/lib/client";
import { fmtDateTime } from "@/lib/labels";
import type { listAudit } from "@/server/services/overview";

const ENTITY: Record<string, string> = {
  task: "Công việc", review: "Nghiệm thu", work_plan: "Kế hoạch tuần", work_template: "Việc định kỳ", monthly_report: "KPI tháng", appeal: "Khiếu nại", exception: "Ngoại lệ", adjustment: "Điểm cộng/trừ",
  target: "Điểm tối thiểu", target_default: "Mức mặc định", policy: "Chính sách KPI", job: "Danh mục", employee: "Nhân sự", user: "Tài khoản", department: "Bộ phận", setting: "Thiết lập", seed: "Nạp dữ liệu",
};
const ACTION: Record<string, string> = {
  APPROVE: "Phê duyệt", APPROVE_LOCK: "Phê duyệt và khóa", ASSIGN_AD_HOC: "Giao đột xuất", CANCEL: "Hủy", CHANGE_DEADLINE: "Đổi hạn", CHANGE_PASSWORD: "Đổi mật khẩu", CLONE: "Sao chép", CORRECT: "Hiệu chỉnh nghiệm thu",
  CREATE: "Tạo", CREATE_DRAFT: "Tạo nháp", DELETE_DRAFT: "Bỏ nháp", DISABLE: "Ngừng dùng", ESCALATE: "Chuyển cấp", EXPORT: "Xuất tệp", GENERATE: "Tạo từ mẫu", IMPORT: "Nhập dữ liệu", ISSUE_RESET_LINK: "Cấp liên kết mật khẩu",
  NEW_VERSION: "Phiên bản mới", OPEN_REVISION: "Lập bản hiệu chỉnh", PROPOSE: "Đề xuất", PUBLISH: "Công bố", REJECT: "Từ chối", REOPEN: "Mở lại", RESET_PASSWORD: "Đặt lại mật khẩu", RETURN: "Trả lại", SEED: "Nạp dữ liệu ban đầu",
  SET_ROLES: "Phân quyền", SUBMIT: "Trình duyệt", UPDATE: "Cập nhật", UPDATE_DRAFT: "Sửa nháp", UPDATE_NOTES: "Sửa nhận xét", ACTIVATE: "Mở khóa", DEACTIVATE: "Vô hiệu hóa", ACCEPT: "Nghiệm thu / đồng ý",
  RETURN_FOR_REVISION: "Trả lại bổ sung", RESPOND: "Giải trình", DECIDED: "Chấp nhận khiếu nại", REJECTED: "Không chấp nhận khiếu nại", ARCHIVE: "Ngừng sử dụng", RESTORE: "Dùng lại", LOGIN_FAILED: "Đăng nhập sai", LOGIN: "Đăng nhập",
};
const show = (v: unknown) => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "(trống)"));

function Diff({ a, b }: { a: unknown; b: unknown }) {
  const [x, y] = [(a ?? {}) as Record<string, unknown>, (b ?? {}) as Record<string, unknown>];
  const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])];
  if (!keys.length) return null;
  return (
    <details>
      <summary className="text-primary">Trước / sau</summary>
      <dl className="mt-1 max-w-md space-y-1 text-xs break-words">
        {keys.map((k) => <div key={k}><dt className="inline font-medium">{k}: </dt><dd className="inline">{k in x && <span className="line-through">{show(x[k])}</span>}{k in x && k in y && " → "}{k in y && show(y[k])}</dd></div>)}
      </dl>
    </details>
  );
}

export default function AuditLog() {
  const me = useMe();
  const [f, set] = useFilters({ actor: "", entity: "", action: "", dept: "", from: "", to: "", page: "1" });
  const res = useApi<Res<typeof listAudit>>(`/audit-events${qs({ actor: f.actor, entity: f.entity, action: f.action, departmentId: f.dept, from: f.from, to: f.to, page: f.page, pageSize: 40 })}`);
  return (
    <>
      <PageHeader title="Nhật ký thao tác" description="Nhật ký chỉ ghi thêm, không sửa hoặc xóa được." />
      <FilterBar>
        <Pick label="Đối tượng" value={f.entity} onChange={(entity) => set({ entity })} all="Tất cả" options={Object.entries(ENTITY).map(([value, label]) => ({ value, label }))} />
        <Pick label="Thao tác" value={f.action} onChange={(action) => set({ action })} all="Tất cả" options={Object.entries(ACTION).map(([value, label]) => ({ value, label }))} />
        <DeptPick value={f.dept} onChange={(dept) => set({ dept })} all="Tất cả" />
        <Labeled label="Từ ngày"><Input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} className="w-40 bg-card" /></Labeled>
        <Labeled label="Đến ngày"><Input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} className="w-40 bg-card" /></Labeled>
        <Search value={f.actor} onChange={(actor) => set({ actor })} placeholder="Tên người thao tác" />
      </FilterBar>
      <Load res={res}>
        {(d) => (
          <Section flush>
            <DataTable
              rows={d.items}
              rowKey={(e) => e.id}
              empty="Không có nhật ký phù hợp"
              server={{ page: d.page, total: d.total, pageSize: d.pageSize, onPage: (p) => set({ page: String(p) }) }}
              cols={[
                { key: "t", header: "Thời điểm", cell: (e) => <span className="whitespace-nowrap">{fmtDateTime(e.createdAt)}</span> },
                { key: "a", header: "Thao tác", mobile: "title", cell: (e) => <span className="font-medium">{ENTITY[e.entityType] ?? e.entityType}: {ACTION[e.action] ?? e.action}</span> },
                { key: "u", header: "Người thao tác", cell: (e) => (e.actorLabel ?? "").replace(/ \(.*\)$/, "") },
                { key: "r", header: "Lý do", className: "min-w-40", cell: (e) => e.reason ?? "—" },
                { key: "d", header: "Nội dung", className: "min-w-40", cell: (e) => <Diff a={e.oldData} b={e.newData} /> },
                ...(me.can.approve ? [{ key: "i", header: "Địa chỉ IP", cell: (e: Res<typeof listAudit>["items"][number]) => e.ip ?? "—" }] : []),
              ]}
            />
          </Section>
        )}
      </Load>
    </>
  );
}
