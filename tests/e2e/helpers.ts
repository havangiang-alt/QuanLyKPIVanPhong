import { type Browser, expect, type Locator, type Page } from "@playwright/test";
import { isoToVn } from "../../src/lib/date-input";

export const SHOTS = "test-results/anh-man-hinh";

export async function login(browser: Browser, user: string, mobile = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill(user);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  return page;
}

/** Gọi API bằng phiên của trang, giống lời gọi của giao diện. */
export async function api(page: Page, method: string, path: string, body?: unknown) {
  const r = await page.request.fetch(`/api/v1${path}`, { method, data: body, headers: { origin: "http://localhost:3102" } });
  return { status: r.status(), body: (await r.json().catch(() => null)) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function ok(page: Page, method: string, path: string, body?: unknown) {
  const r = await api(page, method, path, body);
  expect(r.status, `${method} ${path}: ${JSON.stringify(r.body)}`).toBeLessThan(300);
  return r.body;
}

/** Điền hộp thoại đang mở rồi bấm nút xác nhận. */
export async function dialog(page: Page, submit: string, fields: Record<string, string> = {}) {
  const d = page.getByRole("dialog");
  for (const [label, value] of Object.entries(fields)) {
    const f = d.getByLabel(label);
    const dt = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(value);
    if ((await f.evaluate((e) => e.tagName)) === "SELECT") await f.selectOption(value);
    else if (dt) {
      // Ô ngày gõ dd/mm/yyyy; ô giờ đi kèm nằm cùng hàng
      await typeDate(f, isoToVn(dt[1]));
      if (dt[2]) await f.locator("xpath=ancestor::div[contains(@class,'grid-cols')][1]").getByRole("textbox", { name: "Giờ", exact: true }).fill(dt[2]);
    } else await f.fill(value);
  }
  await d.getByRole("button", { name: submit, exact: true }).click();
  await expect(d).toBeHidden();
}

/** Xóa rồi gõ từng phím vào ô ngày như người dùng; fill một lần không bắt được lỗi xóa chữ khi đang gõ dở. */
export async function typeDate(f: Locator, vn: string) {
  await f.clear();
  await f.pressSequentially(vn);
  await expect(f).toHaveValue(vn);
}
