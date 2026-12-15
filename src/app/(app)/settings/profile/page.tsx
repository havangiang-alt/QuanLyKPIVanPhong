"use client";
import { ChangePassword } from "@/components/app/change-password";
import { Facts, Load, PageHeader, Section } from "@/components/app/page";
import { useMe } from "@/components/app/session";
import { type Res, useApi } from "@/lib/client";
import { EMPLOYMENT, fmtDate, ROLE } from "@/lib/labels";
import type { getEmployee } from "@/server/services/org";

export default function Profile() {
  const me = useMe();
  const res = useApi<Res<typeof getEmployee>>(me.employeeId ? `/employees/${me.employeeId}` : null);
  return (
    <>
      <PageHeader title="Hồ sơ và mật khẩu" />
      <Section title="Tài khoản">
        <Facts items={[["Tên hiển thị", me.displayName], ["Tên đăng nhập", me.login], ["Vai trò", me.roles.map((r) => ROLE[r]).join(", ")], ["Bộ phận phụ trách", me.scopes.map((s) => s.name).join(", ")]]} />
      </Section>
      {me.employeeId && (
        <Section title="Hồ sơ nhân viên" description="Thông tin sai hoặc thiếu, liên hệ quản trị hệ thống để cập nhật.">
          <Load res={res}>
            {(e) => <Facts items={[["Mã nhân viên", e.employeeCode], ["Họ tên", e.fullName], ["Bộ phận", e.departmentName], ["Chức danh", e.jobTitle], ["Ngày sinh", e.birthDate ? fmtDate(e.birthDate) : "Chưa có"], ["Số điện thoại", e.phone], ["Email", e.email], ["Trạng thái", EMPLOYMENT[e.employmentStatus]]]} />}
          </Load>
        </Section>
      )}
      <Section title="Đổi mật khẩu" description="Sau khi đổi, các thiết bị khác đang đăng nhập sẽ bị đăng xuất.">
        <ChangePassword />
      </Section>
    </>
  );
}
