/** Cửa sổ chức năng: nút thao tác luôn nhìn thấy ở mọi cỡ màn hình và kéo được bằng thanh tiêu đề. */
import { expect, type Page, test } from "@playwright/test";
import { login, SHOTS } from "./helpers";

const SIZES = [
  { name: "máy tính", width: 1366, height: 850 },
  { name: "laptop thấp hoặc phóng to", width: 1093, height: 480 },
  { name: "điện thoại", width: 390, height: 664 },
  { name: "điện thoại nằm ngang", width: 740, height: 340 },
];
const PLACES: Record<string, string[]> = {
  "admin.demo": ["/admin/users", "/admin/departments", "/admin/employees", "/catalog", "/catalog/LET.01", "/setup/checklist"],
  "truongphong.hc": ["/admin/kpi-settings", "/admin/kpi-targets", "/proposals", "/workload", "/shifts", "/shifts/first", "/vehicles", "/vehicles/first", "/quality", "/catalog/SK.02"],
  "ketoan.demo": ["/official/first"],
  "nhanvien.ns1": ["/week", "/proposals"],
  "nhanvien.lx1": ["/vehicles"],
  "lanhdao.demo": ["/monthly/reports/first", "/exceptions", "/appeals/manage"],
  "phutrach.bep": ["/work-plans", "/work-plans/first", "/reviews/queue", "/tasks/first", "/monthly/department", "/exceptions"],
  "nhanvien.bep1": ["/my/tasks/first", "/my/kpi"],
};
const LISTS: Record<string, [string, string]> = { "/shifts/first": ["/shifts", "/shifts/"], "/vehicles/first": ["/vehicles", "/vehicles/"], "/official/first": ["/official-reports", "/accounting/"], "/monthly/reports/first": ["/monthly/reports", "/monthly/reports/"], "/work-plans/first": ["/work-plans", "/work-plans/"], "/tasks/first": ["/tasks", "/tasks/"], "/my/tasks/first": ["/me/tasks", "/my/tasks/"] };

async function open(p: Page, path: string) {
  const l = LISTS[path];
  if (!l) return p.goto(path, { waitUntil: "networkidle" });
  const r = await p.request.get(`/api/v1${l[0]}`);
  return p.goto(l[1] + (await r.json()).items[0].id, { waitUntil: "networkidle" });
}
const box = async (p: Page) => (await p.getByRole("dialog").boundingBox())!;

test("mọi cửa sổ nằm trọn trong màn hình và luôn thấy nút thao tác", async ({ browser }) => {
  test.setTimeout(1_200_000);
  const bad: string[] = [];
  let seen = 0;
  for (const [user, paths] of Object.entries(PLACES)) {
    const p = await login(browser, user);
    for (const path of paths) {
      await p.setViewportSize(SIZES[0]!);
      await open(p, path);
      const triggers = p.locator("main button[aria-haspopup=dialog]:enabled:visible");
      const names = [...new Set(await triggers.allInnerTexts())];
      for (const name of names) {
        await p.setViewportSize(SIZES[0]!);
        await triggers.filter({ hasText: name.trim() }).first().click();
        const d = p.getByRole("dialog");
        await expect(d).toBeVisible();
        seen++;
        for (const s of SIZES) {
          await p.setViewportSize(s);
          await p.waitForTimeout(250);
          const b = await box(p);
          const at = `${path} "${name.trim()}" (${s.name})`;
          if (b.x < 0 || b.y < 0 || b.x + b.width > s.width || b.y + b.height > s.height) bad.push(`${at}: cửa sổ tràn màn hình`);
          for (const btn of [...(await d.locator("button[type=submit]").all()), ...(await d.getByRole("button", { name: "Đóng" }).all())])
            if (!(await btn.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && e.contains(t); }))) bad.push(`${at}: nút "${await btn.innerText()}" bị che`);
          const gap = await d.evaluate((e) => {
            const f = e.querySelector("[data-slot=dialog-footer]");
            const c = e.querySelector("[data-slot=dialog-scroll]")!;
            if (!f) return 0;
            c.scrollTop = c.scrollHeight; // cuộn hết: ô cuối không được nằm dưới hàng nút
            const prev = f.previousElementSibling?.getBoundingClientRect().bottom ?? 0;
            const top = f.getBoundingClientRect();
            const res = Math.max(Math.abs(c.getBoundingClientRect().bottom - top.bottom), prev - top.top);
            c.scrollTop = 0;
            return res;
          });
          if (gap > 1) bad.push(`${at}: hàng nút lệch hoặc che nội dung ${gap}px`);
          if (await d.evaluate((e) => { const c = e.querySelector("[data-slot=dialog-scroll]")!; return c.scrollWidth > c.clientWidth + 1; })) bad.push(`${at}: tràn ngang`);
        }
        await p.keyboard.press("Escape");
        await expect(d).toBeHidden();
      }
    }
    await p.context().close();
  }
  expect(bad).toEqual([]);
  expect(seen).toBeGreaterThan(25);
});

test("kéo cửa sổ bằng tiêu đề, không kéo ra ngoài màn hình, mở lại về giữa", async ({ browser }) => {
  const p = await login(browser, "admin.demo");
  await p.goto("/admin/departments");
  const trigger = p.getByRole("button", { name: "Thêm bộ phận" });
  await trigger.click();
  await p.waitForTimeout(300);
  const start = await box(p);
  const drag = async (dx: number, dy: number) => {
    const b = await box(p);
    await p.mouse.move(b.x + 60, b.y + 20);
    await p.mouse.down();
    await p.mouse.move(b.x + 60 + dx, b.y + 20 + dy, { steps: 5 });
    await p.mouse.up();
    return box(p);
  };
  const moved = await drag(200, -90);
  expect(Math.round(moved.x - start.x)).toBe(200);
  expect(Math.round(moved.y - start.y)).toBe(-90);
  await p.screenshot({ path: `${SHOTS}/12-cua-so-da-keo.png` });

  const edge = await drag(3000, 3000);
  expect(edge.x + edge.width).toBeLessThanOrEqual(1366);
  expect(edge.y + edge.height).toBeLessThanOrEqual(850);
  await p.getByRole("dialog").getByLabel("Tên bộ phận").fill("Kéo xong vẫn nhập được");

  await p.setViewportSize({ width: 1000, height: 500 });
  await p.waitForTimeout(200);
  const small = await box(p);
  expect(small.x + small.width).toBeLessThanOrEqual(1000);
  expect(small.y + small.height).toBeLessThanOrEqual(500);

  await p.setViewportSize({ width: 1366, height: 850 });
  await p.keyboard.press("Escape");
  await trigger.click();
  await p.waitForTimeout(300);
  expect(Math.round((await box(p)).x)).toBe(Math.round(start.x));
});
