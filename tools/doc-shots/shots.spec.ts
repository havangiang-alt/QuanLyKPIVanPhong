/** Ảnh màn hình và chữ trên từng màn hình cho tài liệu hướng dẫn sử dụng. Thư mục ra: biến SHOT_DIR (mặc định test-results/doc-shots). */
import { mkdirSync, writeFileSync } from "node:fs";
import { type Browser, type Page, test } from "@playwright/test";
import { api, login } from "../../tests/e2e/helpers";

const OUT = process.env.SHOT_DIR ?? "test-results/doc-shots";
mkdirSync(OUT, { recursive: true });

type Step = { name: string; path?: string; act?: (p: Page) => Promise<void>; full?: boolean };

async function shoot(p: Page, s: Step) {
  try {
    if (s.path) await p.goto(s.path);
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(600);
    if (s.act) await s.act(p);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/${s.name}.png`, fullPage: s.full ?? false });
    const text = await p.locator("body").innerText();
    writeFileSync(`${OUT}/${s.name}.txt`, `${p.url()}\n\n${text}`);
  } catch (e) {
    writeFileSync(`${OUT}/${s.name}.ERROR.txt`, String(e));
  }
}

async function run(browser: Browser, user: string, steps: Step[], mobile = false) {
  const p = await login(browser, user, mobile);
  for (const s of steps) await shoot(p, s);
  await p.context().close();
}

const openButton = (name: string) => async (p: Page) => {
  await p.getByRole("button", { name, exact: true }).first().click();
  await p.getByRole("dialog").waitFor();
};

test("ảnh tài liệu", async ({ browser }) => {
  // Màn hình đăng nhập
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 850 } });
    const p = await ctx.newPage();
    await shoot(p, { name: "00-dang-nhap", path: "/login" });
    await ctx.close();
  }

  // Nhân viên Hành chính
  await run(browser, "nhanvien.hc1", [
    { name: "10-nv-cong-viec-tuan", path: "/week", full: true },
    { name: "11-nv-de-xuat-form", path: "/week", act: openButton("Đề xuất công việc") },
    { name: "12-nv-viec-cua-toi", path: "/my/tasks", full: true },
    {
      name: "13-nv-chi-tiet-viec",
      act: async (p) => {
        const r = await api(p, "GET", "/me/tasks");
        const items = (r.body?.items ?? []) as { id: string; status: string }[];
        const t = items.find((x) => ["DA_GIAO", "DA_NHAN", "DANG_THUC_HIEN"].includes(x.status)) ?? items[0];
        if (t) await p.goto(`/my/tasks/${t.id}`);
        await p.waitForLoadState("networkidle");
      },
      full: true,
    },
    { name: "14-nv-de-xuat-cua-toi", path: "/proposals", full: true },
    { name: "15-nv-kpi-cua-toi", path: "/my/kpi", full: true },
    { name: "16-nv-khieu-nai", path: "/my/appeals", full: true },
    { name: "17-nv-ho-so", path: "/settings/profile" },
  ]);
  // Nhân viên trên điện thoại
  await run(browser, "nhanvien.lt1", [{ name: "18-nv-dien-thoai", path: "/week" }], true);
  // Bảo vệ
  await run(browser, "nhanvien.bv1", [
    { name: "20-bv-lich-ca", path: "/shifts", full: true },
    {
      name: "21-bv-chi-tiet-ca",
      act: async (p) => {
        const link = p.locator('a[href^="/shifts/"]').first();
        if (await link.count()) await link.click();
        await p.waitForLoadState("networkidle");
      },
      full: true,
    },
  ]);
  await run(browser, "nhanvien.bv1", [
    {
      name: "21b-bv-ca-can-nhan",
      path: "/shifts",
      act: async (p) => {
        const card = p.locator('a[href^="/shifts/"]').filter({ hasText: "Cần nhận bàn giao" }).first();
        if (await card.count()) await card.click();
        await p.waitForLoadState("networkidle");
      },
      full: true,
    },
  ]);
  // Lái xe
  await run(browser, "nhanvien.lx1", [
    { name: "22-lx-lich-xe", path: "/vehicles", full: true },
    { name: "23-lx-cong-viec-tuan", path: "/week" },
  ]);
  // Nhân sự, Tạp vụ, Bếp: công việc tuần
  await run(browser, "nhanvien.ns1", [{ name: "24-ns-cong-viec-tuan", path: "/week" }]);
  await run(browser, "nhanvien.tv1", [{ name: "25-tv-cong-viec-tuan", path: "/week" }]);
  await run(browser, "nhanvien.bep1", [{ name: "26-bep-cong-viec-tuan", path: "/week" }]);

  // Trưởng phòng Hành chính
  await run(browser, "truongphong.hc", [
    { name: "30-tp-tong-quan", path: "/dashboard", full: true },
    { name: "31-tp-lich-viec-lap-lai", path: "/work-templates", full: true },
    { name: "32-tp-ke-hoach-tuan", path: "/work-plans", full: true },
    { name: "33-tp-cong-viec-tuan", path: "/week", full: true },
    { name: "34-tp-giao-viec-form", path: "/tasks/new", full: true },
    { name: "35-tp-de-xuat-nhan-vien", path: "/proposals", full: true },
    { name: "36-tp-cho-nghiem-thu", path: "/reviews/queue", full: true },
    {
      name: "37-tp-nghiem-thu-viec",
      path: "/reviews/queue",
      act: async (p) => {
        const link = p.locator('a[href^="/tasks/"]').first();
        if (await link.count()) await link.click();
        await p.waitForLoadState("networkidle");
      },
      full: true,
    },
    {
      name: "37b-tp-hop-thoai-nghiem-thu",
      act: async (p) => {
        await p.getByRole("button", { name: "Nghiệm thu", exact: true }).first().click();
        await p.getByRole("dialog").waitFor();
      },
    },
    { name: "38-tp-dieu-phoi", path: "/workload", full: true },
    { name: "39-tp-danh-sach-viec", path: "/tasks" },
    { name: "40-tp-lich-ca", path: "/shifts", full: true },
    { name: "41-tp-lich-xe", path: "/vehicles", full: true },
    { name: "42-tp-kiem-tra-chat-luong", path: "/quality", full: true },
    { name: "43-tp-bang-kpi-nhom", path: "/monthly/department", full: true },
    { name: "44-tp-khieu-nai", path: "/appeals/manage" },
    { name: "45-tp-ngoai-le", path: "/exceptions", full: true },
    { name: "46-tp-diem-toi-thieu", path: "/admin/kpi-targets", full: true },
    { name: "47-tp-danh-muc", path: "/catalog" },
    { name: "48-tp-danh-muc-chi-tiet", path: "/catalog/HC03.05", full: true },
    { name: "49-tp-bao-cao", path: "/reports" },
  ]);

  // Lãnh đạo
  await run(browser, "lanhdao.demo", [
    { name: "50-ld-tong-quan", path: "/dashboard", full: true },
    { name: "51-ld-phe-duyet-khoa", path: "/monthly/approval", full: true },
    { name: "52-ld-cau-hinh-kpi", path: "/admin/kpi-settings", full: true },
    { name: "53-ld-dieu-kien-van-hanh", path: "/setup/checklist", full: true },
    { name: "54-ld-danh-muc", path: "/catalog" },
    { name: "55-ld-diem-toi-thieu", path: "/admin/kpi-targets" },
    { name: "56-ld-ngoai-le", path: "/exceptions" },
    { name: "57-ld-bao-cao-thang", path: "/monthly/reports", full: true },
  ]);

  // Kế toán
  await run(browser, "ketoan.demo", [
    { name: "60-kt-bao-cao-chinh-thuc", path: "/accounting", full: true },
    {
      name: "61-kt-chi-tiet-bao-cao",
      path: "/accounting",
      act: async (p) => {
        const link = p.locator('a[href^="/accounting/"]').first();
        if (await link.count()) await link.click();
        await p.waitForLoadState("networkidle");
      },
      full: true,
    },
  ]);

  // Quản trị hệ thống
  await run(browser, "admin.demo", [
    { name: "70-qt-tai-khoan", path: "/admin/users" },
    { name: "71-qt-tao-tai-khoan", path: "/admin/users", act: openButton("Tạo tài khoản") },
    { name: "72-qt-nhom-cong-viec", path: "/admin/departments" },
    { name: "73-qt-nhan-su", path: "/admin/employees" },
    { name: "74-qt-nhat-ky", path: "/admin/audit-log" },
  ]);
});
