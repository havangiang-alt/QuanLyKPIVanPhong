import { type Browser, expect, type Page } from "@playwright/test";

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
    if ((await f.evaluate((e) => e.tagName)) === "SELECT") await f.selectOption(value);
    else await f.fill(value);
  }
  await d.getByRole("button", { name: submit, exact: true }).click();
  await expect(d).toBeHidden();
}
