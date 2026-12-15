import { expect, test } from "@playwright/test";
import { api, dialog, login, ok, SHOTS } from "./helpers";

test("đăng nhập sai không vào được và không lộ tài khoản có tồn tại hay không", async ({ page }) => {
  const texts: string[] = [];
  for (const u of ["nhanvien.lt1", "khong.ton.tai"]) {
    await page.goto("/login");
    await page.getByLabel("Tên đăng nhập").fill(u);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Sai-mat-khau-1");
    await page.locator("button[type=submit]").click();
    const alert = page.locator("form [role=alert]");
    await expect(alert).toBeVisible();
    texts.push(await alert.innerText());
  }
  expect(texts[0]).toBe(texts[1]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/login/);
});

test("nhân viên không thấy và không gọi được chức năng quản lý", async ({ browser }) => {
  const p = await login(browser, "nhanvien.hc1");
  await expect(p.getByRole("link", { name: "Tài khoản", exact: true })).toHaveCount(0);
  for (const path of ["/admin/users", "/audit-events", "/reports?kind=monthly-kpi"]) expect((await api(p, "GET", path)).status, path).toBe(403);
  await p.goto("/admin/users");
  await expect(p.getByText(/không có quyền/i).first()).toBeVisible();
});

test("phụ trách Lễ tân bị chặn dữ liệu Bảo vệ nhưng đọc được danh mục", async ({ browser }) => {
  const p = await login(browser, "phutrach.lt");
  const bv = (await ok(p, "GET", "/catalog?departmentCode=BV")).items.find((j: { departmentCode: string }) => j.departmentCode === "BV");
  expect(bv).toBeTruthy();

  const leader = await login(browser, "lanhdao.demo");
  const id = (await ok(leader, "GET", "/departments")).items.find((d: { code: string }) => d.code === "BV").id;
  expect((await api(p, "GET", `/employees?departmentId=${id}`)).status).toBe(403);
  expect((await api(p, "GET", `/tasks?departmentId=${id}`)).status).toBe(403);
});

test("quản trị tạo tài khoản, người dùng tự đặt mật khẩu, khóa thì mất quyền ngay", async ({ browser }) => {
  const admin = await login(browser, "admin.demo");
  await admin.goto("/admin/users");
  await admin.getByRole("button", { name: "Tạo tài khoản" }).click();
  await admin.getByRole("dialog").getByRole("checkbox", { name: "Lãnh đạo công ty" }).check();
  await admin.getByRole("dialog").getByLabel("Tên đăng nhập hoặc email").fill("lanhdao.e2e");
  await admin.getByRole("dialog").getByLabel("Tên hiển thị").fill("Lãnh đạo E2E");
  await admin.getByRole("dialog").getByRole("button", { name: "Tạo tài khoản" }).click();
  const link = await admin.getByLabel("Liên kết đặt mật khẩu", { exact: true }).inputValue();
  await admin.screenshot({ path: `${SHOTS}/10-lien-ket-kich-hoat.png` });
  await admin.keyboard.press("Escape");

  const ctx = await browser.newContext();
  const u = await ctx.newPage();
  await u.goto(link);
  for (const i of await u.locator("input[type=password]").all()) await i.fill("Mat-khau-E2E-2026");
  await u.locator("button[type=submit]").click();
  await u.getByRole("link", { name: "Đăng nhập" }).click();
  await u.getByLabel("Tên đăng nhập").fill("lanhdao.e2e");
  await u.getByLabel("Mật khẩu", { exact: true }).fill("Mat-khau-E2E-2026");
  await u.locator("button[type=submit]").click();
  await u.waitForURL(/dashboard/);
  expect((await api(u, "GET", "/monthly/reports")).status).toBe(200);

  await admin.getByLabel("Tìm kiếm").fill("lanhdao.e2e");
  await admin.getByRole("row", { name: /lanhdao\.e2e/ }).getByRole("button", { name: "Khóa", exact: true }).click();
  await dialog(admin, "Khóa tài khoản", { "Lý do": "Kết thúc kiểm thử" });
  expect((await api(u, "GET", "/monthly/reports")).status).toBe(401);
});

test("khiếu nại: nhân viên gửi, phụ trách giải trình, lãnh đạo quyết định đổi điểm", async ({ browser }) => {
  const nv = await login(browser, "nhanvien.tv4", true);
  const items = (await ok(nv, "GET", "/me/tasks?pageSize=100")).items as { id: string; assignments: { status: string; rate: string | null }[] }[];
  const t = items.find((i) => i.assignments[0]!.status === "DA_NGHIEM_THU" && Number(i.assignments[0]!.rate) < 1)!;
  await nv.goto(`/my/tasks/${t.id}`);
  await nv.getByRole("button", { name: "Khiếu nại kết quả" }).click();
  await dialog(nv, "Gửi khiếu nại", { "Lý do và căn cứ": "Đã bổ sung phần việc còn thiếu trong ngày" });

  const pt = await login(browser, "phutrach.lt");
  await pt.goto("/appeals/manage");
  await pt.getByRole("button", { name: "Giải trình" }).first().click();
  await pt.getByRole("dialog").locator("textarea").first().fill("Đã kiểm tra lại, phần việc đã bổ sung đủ");
  await pt.getByRole("dialog").locator("button[type=submit]").click();
  await expect(pt.getByRole("dialog")).toBeHidden();
  await pt.screenshot({ path: `${SHOTS}/11-khieu-nai.png`, fullPage: true });

  const leader = await login(browser, "lanhdao.demo");
  const list = (await ok(leader, "GET", "/appeals")).items as { id: string; fullName: string; status: string }[];
  const a = list.find((x) => x.fullName === "Tạp vụ DEMO 04" && x.status === "RESPONDED")!;
  expect(a).toBeTruthy();
  await leader.goto("/appeals/manage");
  const card = leader.locator("section, article, li, div").filter({ hasText: "Tạp vụ DEMO 04" }).filter({ has: leader.getByRole("button", { name: "Quyết định" }) }).last();
  await card.getByRole("button", { name: "Quyết định" }).click();
  await leader.getByRole("dialog").getByLabel("Kết quả").selectOption("DECIDED");
  await leader.getByRole("dialog").getByLabel("Mức nghiệm thu mới").selectOption("1");
  await leader.getByRole("dialog").getByLabel("Nội dung quyết định").fill("Chấp nhận, phần bổ sung đạt yêu cầu");
  await leader.getByRole("dialog").locator("button[type=submit]").click();
  await expect(leader.getByRole("dialog")).toBeHidden();
  const after = (await ok(nv, "GET", `/tasks/${t.id}`)) as { assignments: { rate: string; assignedPoints: string; awardedPoints: string }[]; reviews: unknown[] };
  expect(Number(after.assignments[0]!.rate)).toBe(1);
  expect(Number(after.assignments[0]!.awardedPoints)).toBe(Number(after.assignments[0]!.assignedPoints));
  expect(after.reviews.length).toBe(2); // bản nghiệm thu cũ vẫn còn
});

/** Mỗi màn hình mở được, không lỗi console, không tràn ngang trên máy tính và điện thoại. */
const SCREENS: Record<string, string[]> = {
  "admin.demo": ["/dashboard", "/admin/users", "/admin/departments", "/admin/employees", "/admin/audit-log", "/catalog", "/catalog/LET.01", "/setup/checklist", "/settings/profile"],
  "truongphong.hc": ["/dashboard", "/week", "/proposals", "/workload", "/shifts", "/vehicles", "/quality", "/accounting", "/catalog", "/catalog/SK.02", "/catalog/NS.09", "/admin/kpi-settings", "/admin/kpi-targets", "/tasks/new", "/monthly/department", "/setup/checklist"],
  "ketoan.demo": ["/accounting", "/settings/profile"],
  "nhanvien.ns1": ["/week", "/proposals", "/my/kpi", "/vehicles"],
  "nhanvien.lx1": ["/week", "/vehicles"],
  "nhanvien.bv1": ["/shifts", "/quality"],
  "lanhdao.demo": ["/dashboard", "/week", "/workload", "/shifts", "/vehicles", "/accounting", "/monthly/approval", "/monthly/department", "/exceptions", "/exceptions?tab=adjustments", "/appeals/manage", "/reports", "/reports?kind=monthly-kpi", "/reports?kind=grades", "/reports?kind=overdue", "/reports?kind=pending-reviews", "/reports?kind=appeals", "/history", "/tasks"],
  "phutrach.bep": ["/dashboard", "/work-plans", "/tasks", "/tasks/new", "/reviews/queue", "/work-templates", "/monthly/department"],
  "nhanvien.bep1": ["/dashboard", "/my/tasks", "/my/kpi", "/my/appeals", "/history", "/settings/profile"],
};
for (const mobile of [false, true])
  test(`mọi màn hình hiển thị đúng trên ${mobile ? "điện thoại" : "máy tính"}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const bad: string[] = [];
    for (const [user, paths] of Object.entries(SCREENS)) {
      const p = await login(browser, user, mobile);
      p.on("console", (m) => m.type() === "error" && bad.push(`${p.url()} console: ${m.text()}`));
      p.on("pageerror", (e) => bad.push(`${p.url()} ${e.message}`));
      for (const path of paths) {
        await p.goto(path, { waitUntil: "networkidle" });
        await expect(p.getByRole("heading", { level: 1 })).toBeVisible();
        const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 0) bad.push(`${path} tràn ngang ${over}px`);
        if (await p.getByRole("button", { name: "Thử lại" }).count()) bad.push(`${path} không tải được dữ liệu`);
      }
    }
    expect(bad).toEqual([]);
  });
