/** Luồng bắt buộc: giao việc → nhân viên hoàn thành → nghiệm thu → tính KPI → lãnh đạo phê duyệt → xuất báo cáo. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { vnDate, vnMonth } from "../../src/domain/time";
import { api, dialog, login, ok, SHOTS, typeDate } from "./helpers";
import { isoToVn } from "../../src/lib/date-input";

const TITLE = "Trực quầy ca tăng cường E2E";
const month = vnMonth();
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("giao việc tới xuất báo cáo KPI tháng của bộ phận Lễ tân", async ({ browser }) => {
  test.setTimeout(300_000);
  const manager = await login(browser, "phutrach.lt");
  const nv1 = await login(browser, "nhanvien.lt1", true);
  const nv2 = await login(browser, "nhanvien.lt2", true);
  const leader = await login(browser, "lanhdao.demo");

  await test.step("Phụ trách giao việc", async () => {
    await manager.goto("/tasks/new");
    await manager.getByLabel("Bộ phận").selectOption({ label: "Lễ tân" });
    await manager.getByLabel("Mã công việc").selectOption("LET.01");
    await manager.getByLabel("Tên việc").fill(TITLE);
    await manager.getByLabel("Ca / khu vực / phạm vi").fill("Ca E2E");
    await expect(manager.getByLabel(/^Số lượng/)).toHaveCount(0); // quy tắc 7 nhóm không nhân số lượng
    await typeDate(manager.getByLabel("Ngày bắt đầu"), isoToVn(vnDate()));
    await manager.getByLabel("Giờ bắt đầu").fill("00:01");
    await typeDate(manager.getByLabel("Hạn hoàn thành"), isoToVn(vnDate()));
    await manager.getByLabel("Giờ đến hạn").fill("23h58"); // gõ kiểu "23h58" vẫn hợp lệ
    await manager.getByLabel("Bắt buộc có tệp minh chứng").check();
    await manager.getByLabel(/Lễ tân DEMO 01/).check();
    await manager.getByLabel("Lý do giao đột xuất").fill("Tăng cường trực quầy phục vụ đoàn khách");
    await expect(manager.getByText("6,00").first()).toBeVisible(); // D3 × 2 × Q1
    await manager.screenshot({ path: `${SHOTS}/01-giao-viec.png`, fullPage: true });
    await manager.getByRole("button", { name: "Giao việc ngay" }).click();
    await manager.waitForURL(/\/(work-plans|tasks)\/[0-9a-f-]{36}/);
  });

  await test.step("Nhân viên nhận việc, nộp minh chứng và đề nghị hoàn thành", async () => {
    await nv1.goto("/my/tasks");
    await nv1.getByText(TITLE).click();
    await nv1.getByRole("button", { name: "Đã nhận việc" }).click();
    await nv1.getByRole("button", { name: "Bắt đầu thực hiện" }).click();
    await expect(nv1.getByRole("button", { name: "Đề nghị hoàn thành" })).toBeVisible();

    await nv1.getByRole("button", { name: "Đề nghị hoàn thành" }).click();
    await nv1.getByRole("dialog").getByLabel("Kết quả đã thực hiện").fill("Đã trực đủ 2 ca");
    await nv1.getByRole("dialog").getByRole("button", { name: "Gửi nghiệm thu" }).click();
    await expect(nv1.getByRole("dialog").getByRole("alert")).toContainText("bắt buộc có minh chứng"); // chưa có tệp: bị chặn
    await nv1.getByRole("dialog").getByRole("button", { name: "Đóng" }).last().click();

    await nv1.getByLabel("Chọn tệp minh chứng").setInputFiles({ name: "so-truc.png", mimeType: "image/png", buffer: PNG });
    await expect(nv1.getByRole("button", { name: /so-truc\.png/ })).toBeVisible();
    await nv1.getByRole("button", { name: "Đề nghị hoàn thành" }).click();
    await dialog(nv1, "Gửi nghiệm thu", { "Kết quả đã thực hiện": "Đã trực đủ 2 ca, bàn giao sổ trực" });
    await expect(nv1.getByText("Đang chờ phụ trách nghiệm thu")).toBeVisible();
    await nv1.screenshot({ path: `${SHOTS}/02-nhan-vien-nop.png`, fullPage: true });
  });

  await test.step("Phụ trách nghiệm thu 70%", async () => {
    await manager.goto("/reviews/queue");
    await manager.getByRole("link", { name: TITLE }).click();
    await expect(manager.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    await manager.getByRole("button", { name: "Nghiệm thu", exact: true }).click();
    const d = manager.getByRole("dialog");
    await d.getByLabel("Mức hoàn thành").selectOption("0.7");
    await expect(d.getByText("4,20")).toBeVisible();
    await manager.screenshot({ path: `${SHOTS}/03-nghiem-thu.png` });
    await dialog(manager, "Xác nhận nghiệm thu", { "Nhận xét": "Bàn giao sổ trực chậm một ca" });
    await expect(manager.getByText("Đã nghiệm thu", { exact: true }).first()).toBeVisible();
  });

  await test.step("Hoàn tất các việc còn lại của tháng", async () => {
    const lt = (await ok(manager, "GET", "/departments")).items.find((d: { code: string }) => d.code === "LT").id;
    const plans = (await ok(manager, "GET", `/work-plans?departmentId=${lt}&month=${month}`)).items as { id: string; status: string }[];
    for (const p of plans.filter((x) => x.status === "DRAFT")) {
      await manager.goto(`/work-plans/${p.id}`);
      await manager.getByRole("button", { name: "Công bố kế hoạch" }).click();
      await dialog(manager, "Công bố");
    }
    for (const nv of [nv1, nv2]) {
      const items = (await ok(nv, "GET", `/me/tasks?month=${month}&pageSize=100`)).items as { assignments: { id: string; status: string }[] }[];
      expect(items.length).toBeGreaterThan(1);
      for (const a of items.flatMap((i) => i.assignments)) {
        if (a.status === "CHUA_THUC_HIEN") await ok(nv, "POST", `/me/tasks/${a.id}/progress`, { status: "DANG_THUC_HIEN" });
        if (["CHUA_THUC_HIEN", "DANG_THUC_HIEN"].includes(a.status)) await ok(nv, "POST", `/me/tasks/${a.id}/submit`, { completionNote: "Đã hoàn thành đủ ca" });
      }
    }
    for (const q of (await ok(manager, "GET", `/reviews/queue?departmentId=${lt}`)).items) await ok(manager, "POST", `/reviews/${q.assignment.id}`, { outcome: "ACCEPT", acceptanceRate: "1", comment: "" });
  });

  await test.step("Phụ trách lập bảng KPI và trình duyệt", async () => {
    await manager.goto(`/monthly/department?month=${month}`);
    await manager.getByLabel("Bộ phận").selectOption({ label: "Lễ tân" });
    await expect(manager.getByRole("button", { name: "PDF" })).toBeDisabled();
    await manager.getByRole("button", { name: "Lập bảng KPI tháng" }).click();
    await manager.getByRole("button", { name: "Trình phê duyệt" }).click();
    await dialog(manager, "Trình phê duyệt");
    await expect(manager.getByText("Chờ lãnh đạo duyệt").or(manager.getByText(/trình lúc/)).first()).toBeVisible();
    await manager.screenshot({ path: `${SHOTS}/04-bang-kpi-da-trinh.png`, fullPage: true });
  });

  let reportId = "";
  await test.step("Lãnh đạo phê duyệt và khóa", async () => {
    const items = (await ok(leader, "GET", `/monthly/reports?month=${month}`)).items as { id: string; departmentName: string }[];
    reportId = items.find((r) => r.departmentName === "Lễ tân")!.id;
    expect((await api(leader, "GET", `/monthly/reports/${reportId}/export?format=pdf`)).status).toBe(409);
    expect((await api(manager, "POST", `/monthly/reports/${reportId}/approve-lock`, { expectedHash: "x" })).status).toBe(403);
    await leader.goto(`/monthly/approval?month=${month}`);
    await leader.getByRole("row", { name: /Lễ tân/ }).first().getByRole("link").first().click();
    await leader.getByRole("button", { name: "Phê duyệt và khóa" }).click();
    await leader.screenshot({ path: `${SHOTS}/05-phe-duyet.png` });
    await dialog(leader, "Phê duyệt và khóa");
    await expect(leader.getByText("Đã khóa").first()).toBeVisible();
    await leader.screenshot({ path: `${SHOTS}/06-da-khoa.png`, fullPage: true });
  });

  const sheet = (await ok(leader, "GET", `/monthly/reports/${reportId}`)).sheet;
  const row = sheet.rows.find((r: { fullName: string }) => r.fullName === "Lễ tân DEMO 01");
  // A = các ca LET.01 đã giao (6 điểm/tuần) + 4,2; KPI = A / T × 100.
  expect(Number(row.kpi)).toBeCloseTo((Number(row.awardedPoints) / Number(row.target)) * 100, 6);
  expect(row.tasks.find((t: { title: string }) => t.title === TITLE).awardedPoints).toMatch(/^4\.20*$/);

  await test.step("Xuất PDF, Excel, CSV", async () => {
    const get = async (name: string) => {
      const [d] = await Promise.all([leader.waitForEvent("download"), leader.getByRole("button", { name, exact: true }).click()]);
      const path = `${SHOTS}/${d.suggestedFilename()}`;
      await d.saveAs(path);
      return readFileSync(path);
    };
    expect((await get("PDF")).subarray(0, 5).toString()).toBe("%PDF-");
    const xlsx = await JSZip.loadAsync(await get("XLSX"));
    expect(Object.keys(xlsx.files)).toContain("xl/workbook.xml");
    const csv = (await get("CSV")).toString("utf8");
    expect(csv).toContain("Lễ tân DEMO 01");
    expect(csv).toContain("Lãnh đạo DEMO");
  });

  await test.step("Tháng đã khóa không sửa được; nhân viên thấy KPI chính thức", async () => {
    const t = row.tasks.find((x: { title: string }) => x.title === TITLE);
    const r = await api(leader, "POST", `/reviews/${t.assignmentId}`, { outcome: "ACCEPT", acceptanceRate: "1", comment: "thử sửa" });
    expect(r.status).toBe(409);
    await nv1.goto(`/my/kpi?month=${month}`);
    await expect(nv1.getByText(/Chính thức, đã khóa/)).toBeVisible();
    await nv1.screenshot({ path: `${SHOTS}/07-kpi-ca-nhan.png`, fullPage: true });
  });
});
