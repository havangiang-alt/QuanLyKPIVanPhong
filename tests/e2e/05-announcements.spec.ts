/** Thông báo chung: trưởng phòng soạn và gửi, nhân viên thấy ở chuông và xác nhận; phụ trách bộ phận không có chức năng gửi. */
import { expect, test } from "@playwright/test";
import { dialog, login, SHOTS } from "./helpers";

test("trưởng phòng gửi thông báo chung, nhân viên nhận và xác nhận đã nắm", async ({ browser }) => {
  const head = await login(browser, "truongphong.hc");
  await head.getByRole("navigation", { name: "Chức năng" }).getByRole("link", { name: "Gửi thông báo" }).click();
  await head.getByRole("button", { name: "Soạn thông báo" }).click();
  await head.getByRole("dialog").getByLabel("Mức độ").selectOption("IMPORTANT");
  await head.getByRole("dialog").getByLabel(/Yêu cầu người nhận/).check();
  await head.screenshot({ path: `${SHOTS}/30-soan-thong-bao.png` });
  await dialog(head, "Gửi thông báo", { "Tiêu đề": "Lịch nghỉ Tết E2E", "Nội dung": "Nghỉ từ 05/02.\nĐi làm lại 15/02." });
  await expect(head.getByText(/Đã gửi tới \d+ người/)).toBeVisible();
  const row = head.getByRole("row", { name: /Lịch nghỉ Tết E2E/ });
  await expect(row.getByText("Quan trọng")).toBeVisible();
  await expect(row.getByText(/^0\/\d+$/).first()).toBeVisible();

  const nv = await login(browser, "nhanvien.lt1");
  // Số chưa xem hiện cả trên tab trình duyệt: "(1) Tên ứng dụng" và chấm đỏ trên biểu tượng tab
  await expect(nv).toHaveTitle(/^\(\d+\) /);
  await expect(nv.locator('link[rel~="icon"]').first()).toHaveAttribute("href", /^data:image\/svg\+xml,.*dc2626/);
  await nv.getByRole("button", { name: /^Thông báo, \d+ chưa đọc/ }).click();
  const item = nv.getByRole("menuitem").filter({ hasText: "Lịch nghỉ Tết E2E" });
  await expect(item).toContainText("Đi làm lại 15/02.");
  await nv.screenshot({ path: `${SHOTS}/31-nhan-thong-bao.png` });
  await item.getByRole("button", { name: "Xác nhận đã nắm" }).click();
  await expect(item).toContainText("đã xác nhận");

  await head.reload();
  await expect(head.getByRole("row", { name: /Lịch nghỉ Tết E2E/ }).getByText(/^1\/\d+$/)).toHaveCount(2);

  const lt = await login(browser, "phutrach.lt");
  await expect(lt.getByRole("navigation", { name: "Chức năng" }).getByRole("link", { name: "Gửi thông báo" })).toHaveCount(0);
  await lt.goto("/admin/announcements");
  await expect(lt.getByText("Không có quyền xem")).toBeVisible();
});
