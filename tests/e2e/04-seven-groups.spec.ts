/** Các màn hình mới của quy tắc 7 nhóm, thao tác bằng giao diện. */
import { expect, test } from "@playwright/test";
import { addDays, vnDate, weekStartOf } from "../../src/domain/time";
import { api, dialog, login, ok, SHOTS } from "./helpers";

test("đề xuất của nhân viên Nhân sự → trưởng phòng duyệt", async ({ browser }) => {
  const nv = await login(browser, "nhanvien.ns2", true);
  await nv.goto("/week");
  await nv.getByRole("button", { name: "Đề xuất công việc" }).click();
  const d = nv.getByRole("dialog");
  await d.getByLabel("Mã công việc").selectOption("NS.02");
  await d.getByLabel("Tên việc cụ thể").fill("Đăng tin tuyển lái xe E2E");
  await d.getByLabel("Sản phẩm sẽ bàn giao").fill("Tin đã đăng đúng kênh, lưu liên kết");
  await expect(d.getByText("Điểm cơ bản 4")).toBeVisible();
  await expect(d.getByLabel("Giờ kết thúc")).toHaveValue("17:30");
  await d.getByLabel("Giờ bắt đầu").fill("9h");
  await nv.screenshot({ path: `${SHOTS}/20-de-xuat.png` });
  await d.getByRole("button", { name: "Gửi đề xuất" }).click();
  await expect(d).toBeHidden();

  const head = await login(browser, "truongphong.hc");
  await head.goto("/proposals");
  const row = head.getByRole("row", { name: /Đăng tin tuyển lái xe E2E/ });
  await expect(row.getByText(/^Từ 09:00/)).toBeVisible();
  await expect(row.getByText(/^Hạn 17:30/)).toBeVisible();
  await row.getByRole("button", { name: "Duyệt", exact: true }).click();
  await dialog(head, "Duyệt đề xuất");
  await expect(row).toHaveCount(0);
  await nv.goto("/proposals");
  await expect(nv.getByRole("listitem").filter({ hasText: "Đăng tin tuyển lái xe E2E" }).getByText("Đã duyệt", { exact: true })).toBeVisible();
});

test("bàn giao ca: người sau tự xác nhận, trưởng phòng xử lý ngoại lệ", async ({ browser }) => {
  const head = await login(browser, "truongphong.hc");
  await head.goto("/shifts");
  await head.screenshot({ path: `${SHOTS}/21-lich-ca.png`, fullPage: true });
  const day = addDays(vnDate(), -1);
  const list = (await ok(head, "GET", `/shifts?from=${day}&to=${day}`)).items as { id: string; fullName: string; received: { confirmed: boolean } | null }[];
  const s = list.find((x) => x.received && !x.received.confirmed)!;
  const n = Number(/(\d+)$/.exec(s.fullName)![1]);
  const other = await login(browser, `nhanvien.bv${n === 5 ? 1 : n + 1}`, true);
  const me = await login(browser, `nhanvien.bv${n}`, true);
  await other.goto(`/shifts/${s.id}`);
  await expect(other.getByRole("button", { name: "Xác nhận nhận ca" })).toHaveCount(0);
  await me.goto(`/shifts/${s.id}`);
  await me.getByRole("button", { name: "Xác nhận nhận ca" }).click();
  await me.screenshot({ path: `${SHOTS}/22-nhan-ca.png` });
  await dialog(me, "Xác nhận");
  await expect(me.getByText("Đủ hai bên xác nhận")).toBeVisible();
  await head.goto(`/shifts/${s.id}`);
  await head.getByRole("button", { name: "Xử lý ngoại lệ" }).click();
  await dialog(head, "Lưu kết quả", { "Kết quả xử lý": "Đã cấp bộ đàm thay thế" });
  await expect(head.getByText(/Đã cấp bộ đàm thay thế/)).toBeVisible();
});

test("lịch xe: đặt, duyệt, kiểm tra an toàn không đạt thì xe bị tạm ngừng", async ({ browser }) => {
  const nv = await login(browser, "nhanvien.hc1");
  const day = addDays(vnDate(), 4);
  await nv.goto("/vehicles");
  await nv.getByRole("button", { name: "Đặt xe" }).click();
  const car = (await ok(nv, "GET", "/vehicles")).items.find((v: { usable: boolean }) => v.usable).id;
  await dialog(nv, "Gửi yêu cầu", { "Loại chuyến": "NORMAL", "Giờ đi": `${day}T08:00`, "Giờ về dự kiến": `${day}T10:00`, "Điểm đến": "Kho E2E", "Mục đích": "Nhận hàng mẫu", Xe: car }).catch(async () => {
    // Nhãn "Xe" trùng một phần nhãn khác: chọn trực tiếp theo tên trường
    const d = nv.getByRole("dialog");
    await d.locator("select[name=car]").selectOption(car);
    await d.getByRole("button", { name: "Gửi yêu cầu", exact: true }).click();
    await expect(d).toBeHidden();
  });
  const head = await login(browser, "truongphong.hc");
  const b = ((await ok(head, "GET", `/vehicle-bookings?from=${day}&to=${day}`)).items as { id: string; detail: { destination: string } }[]).find((x) => x.detail.destination === "Kho E2E")!;
  const lx = (await ok(head, "GET", "/employees?q=Lái xe DEMO 01")).items[0].id;
  await ok(head, "POST", `/vehicle-bookings/${b.id}/decide`, { approve: true, driverId: lx });

  const driver = await login(browser, "nhanvien.lx1", true);
  await driver.goto(`/vehicles?week=${addDays(day, 1 - (new Date(`${day}T00:00:00Z`).getUTCDay() || 7))}`);
  const item = driver.getByRole("listitem").filter({ hasText: "Kho E2E" });
  await item.getByRole("button", { name: "Kiểm tra và xuất xe" }).click();
  const d = driver.getByRole("dialog");
  for (const x of (await d.getByRole("checkbox").all()).slice(1)) await x.check(); // bỏ mục phanh, lái
  await driver.screenshot({ path: `${SHOTS}/23-kiem-tra-xe.png` });
  await d.getByRole("button", { name: "Xác nhận xuất xe" }).click();
  await expect(d.getByRole("alert")).toContainText("Không được xuất xe");
  await head.goto("/vehicles");
  await expect(head.getByText(/Kiểm tra trước chuyến không đạt/).first()).toBeVisible();
  await head.screenshot({ path: `${SHOTS}/24-lich-xe.png`, fullPage: true });
});

test("Kế toán chỉ thấy báo cáo chính thức và xác nhận từng bản", async ({ browser }) => {
  const kt = await login(browser, "ketoan.demo");
  await expect(kt).toHaveURL(/accounting/);
  for (const u of ["/monthly/overview", "/reviews/queue", "/kpi/targets", "/workload"]) expect((await api(kt, "GET", u)).status, u).toBe(403);
  const row = kt.getByRole("row", { name: /Nhà bếp/ }).first();
  await row.getByRole("button", { name: "Xác nhận tiếp nhận" }).click();
  await expect(row.getByText("Chưa xử lý")).toBeVisible();
  await row.getByRole("link").click();
  await expect(kt.getByRole("heading", { name: "Kết quả" })).toBeVisible();
  await kt.screenshot({ path: `${SHOTS}/25-ke-toan.png`, fullPage: true });
});

test("nghiệm thu theo tiêu chí: thiếu tiêu chí trọng yếu không chấm được 100%", async ({ browser }) => {
  const head = await login(browser, "truongphong.hc");
  const q = (await ok(head, "GET", "/reviews/queue")).items as { id: string; title: string; criteria: unknown[] }[];
  const t = q.find((x) => x.criteria.length)!;
  await head.goto(`/tasks/${t.id}`);
  await head.getByRole("button", { name: "Nghiệm thu", exact: true }).first().click();
  const d = head.getByRole("dialog");
  await d.getByLabel("Mức hoàn thành").selectOption("1");
  await expect(d.getByText(/Còn tiêu chí trọng yếu chưa đạt/)).toBeVisible();
  await head.screenshot({ path: `${SHOTS}/26-tieu-chi.png` });
  await d.getByRole("button", { name: "Xác nhận nghiệm thu" }).click();
  await expect(d.getByText(/không thể nghiệm thu 100%/i).last()).toBeVisible();
  for (const c of await d.getByRole("checkbox").all()) await c.check();
  await dialog(head, "Xác nhận nghiệm thu");
  await head.goto("/week");
  await head.screenshot({ path: `${SHOTS}/27-tuan-ba-khu-vuc.png`, fullPage: true });
  await head.goto("/workload");
  await head.screenshot({ path: `${SHOTS}/28-tai-viec.png`, fullPage: true });
});

test("lịch việc lặp lại: thêm việc cho một người, tạo nháp tuần sau rồi bấm một nút giao việc tuần", async ({ browser }) => {
  const head = await login(browser, "truongphong.hc");
  await head.goto("/work-templates");
  await expect(head.getByRole("heading", { name: "Lịch việc lặp lại" })).toBeVisible();
  const person = head.locator("section").filter({ hasText: "· Lễ tân" }).first();
  await person.getByRole("button", { name: "Thêm việc" }).click();
  const d = head.getByRole("dialog");
  await d.getByLabel("Mã công việc (đã duyệt)").selectOption({ index: 1 });
  await d.getByLabel("Tên việc").fill("Kiểm tra sổ khách E2E");
  await d.getByLabel("Lặp lại").selectOption("BIWEEKLY");
  await expect(d.getByLabel("Tuần bắt đầu chu kỳ")).toBeVisible();
  await head.screenshot({ path: `${SHOTS}/29-them-viec-lap-lai.png` });
  await d.getByRole("button", { name: "Lưu việc", exact: true }).click();
  await expect(d).toBeHidden();
  await expect(head.getByText("Kiểm tra sổ khách E2E").first()).toBeVisible();
  await head.getByRole("button", { name: "Tạo việc nháp" }).click();
  await dialog(head, "Tạo việc nháp");
  await expect(head.getByText(/việc nháp chờ giao/).first()).toBeVisible();
  await head.screenshot({ path: `${SHOTS}/30-giao-viec-tuan.png`, fullPage: true });
  await head.getByRole("button", { name: "Giao việc tuần" }).click();
  await dialog(head, "Giao việc");
  await expect(head.getByText(/việc nháp chờ giao/)).toHaveCount(0);
});

test("xóa kế hoạch tuần nháp chưa có việc", async ({ browser }) => {
  const head = await login(browser, "truongphong.hc");
  const depts = (await ok(head, "GET", "/departments")).items as { id: string; code: string }[];
  const week = addDays(weekStartOf(vnDate()), 7 * 9);
  const plan = await ok(head, "POST", "/work-plans", { departmentId: depts.find((d) => d.code === "TV")!.id, weekStart: week });
  await head.goto(`/work-plans/${plan.id}`);
  await head.getByRole("button", { name: "Xóa", exact: true }).click();
  await head.getByRole("dialog").getByRole("button", { name: "Xóa kế hoạch" }).click();
  await head.waitForURL((u) => u.pathname === "/work-plans");
  expect((await api(head, "GET", `/work-plans/${plan.id}`)).status).toBe(404);
});

test("quản trị bật tự hoàn thành cuối ngày cho nhóm Tạp vụ; trưởng phòng mở màn hình kiểm tra ngẫu nhiên", async ({ browser }) => {
  const admin = await login(browser, "admin.demo");
  await admin.goto("/admin/departments");
  const row = admin.getByRole("row", { name: /Tạp vụ/ }).first();
  await expect(row.getByText("Không", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Sửa" }).click();
  await admin.getByRole("dialog").getByLabel(/Tự động hoàn thành 100% cuối ngày/).check();
  await dialog(admin, "Lưu");
  await expect(row.getByText(/^Áp dụng từ/)).toBeVisible();
  // Nhóm khác không bị ảnh hưởng
  await expect(admin.getByRole("cell", { name: /^Áp dụng từ/ })).toHaveCount(1);

  const head = await login(browser, "truongphong.hc");
  await head.goto("/dashboard");
  await head.getByRole("link", { name: "Kiểm tra ngẫu nhiên" }).first().click();
  await expect(head.getByRole("heading", { name: "Kiểm tra ngẫu nhiên" })).toBeVisible();
  await expect(head.getByText("Không có việc tự hoàn thành nào chờ kiểm tra trong tháng này.")).toBeVisible();
  await head.screenshot({ path: `${SHOTS}/26-kiem-tra-ngau-nhien.png` });

  await row.getByRole("button", { name: "Sửa" }).click();
  await admin.getByRole("dialog").getByLabel(/Tự động hoàn thành 100% cuối ngày/).uncheck();
  await dialog(admin, "Lưu");
  await expect(row.getByText("Không", { exact: true })).toBeVisible();
});
