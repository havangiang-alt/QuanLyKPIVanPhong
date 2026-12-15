/** Xuất bảng KPI chính thức (chỉ kỳ đã khóa) và các báo cáo quản trị. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import type { Content, TableCell } from "pdfmake/interfaces";
import { z } from "zod";
import { getDb } from "@/db";
import { monthlyReports, reportExports, workPackages } from "@/db/schema";
import { Decimal, sumDec } from "@/domain/kpi";
import { addDays, isoWeekLabel, vnMonth, vnDate, weekStartOf } from "@/domain/time";
import { toCsv } from "@/lib/csv";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";
import {
  ADJUSTMENT_KIND,
  APPEAL_STATUS,
  AUTO_ACCEPT_LABEL,
  CANCEL_KIND,
  EXCEPTION_STATUS,
  EXCEPTION_TYPE,
  fmt,
  fmtDate,
  fmtDateTime,
  fmtKpi,
  fmtMonth,
  fmtNum,
  fmtRate,
  NOT_EVALUATED,
  PRIORITY,
  RESOLUTION,
  TASK_STATUS,
} from "@/lib/labels";
import { zDate, zMonth } from "../api";
import { audit } from "../audit";
import { assertReadDept, canReadDept, isAccountant, readableDeptIds } from "../authz";
import { addTable, type ExportFormat, type FileOut, MIME, page, renderPdf, renderTable, tableLayout, type TableData, th } from "../render";
import { type Ctx, sha256 } from "../session";
import { listAppeals } from "./disputes";
import { loadLocked, monthOverview, type ReportPayload, type ScoreRow } from "./monthly";
import { DONE_FOR_DUE, taskFilters, taskRows, zTaskQuery } from "./tasks";

export const zFormat = z.object({ format: z.enum(["pdf", "xlsx", "csv"]) });

/** Giá trị số đúng như snapshot, bỏ số 0 thừa; không làm tròn. */
const plain = (v: string | null) => (v === null ? null : new Decimal(v).toFixed());
const gradeText = (r: ScoreRow) => (r.evaluation === "NOT_EVALUATED_VALID_ABSENCE" ? NOT_EVALUATED : r.grade);
const isKpi7 = (p: ReportPayload) => p.sheet.policy.calcMode === "KPI7";
const reviewerText = (t: ScoreRow["tasks"][number]) => (t.acceptanceMode === "AUTO_NO_EXCEPTION" ? AUTO_ACCEPT_LABEL : t.reviewer);
const notes = (r: ScoreRow, p: ReportPayload) => [r.exceptionNote, r.groupSlices?.map((g) => `${g.departmentName} ${fmtDate(g.from)}–${fmtDate(g.to)}: giao ${fmt(g.assignedPoints)}, đạt ${fmt(g.awardedPoints)}`).join("; "), p.employeeNotes[r.employeeId]].filter(Boolean).join("; ");

export async function exportReport(ctx: Ctx, id: string, format: ExportFormat): Promise<FileOut & { sha256: string }> {
  const db = getDb();
  const [meta] = await db.select({ d: monthlyReports.departmentId }).from(monthlyReports).where(eq(monthlyReports.id, id));
  // Kế toán chỉ nhận được bản đã phát hành: loadLocked từ chối mọi bản chưa khóa
  if (!meta || !(canReadDept(ctx.user, meta.d) || isAccountant(ctx.user))) throw notFound("Bảng KPI tháng");
  const { report, payload, sha256: reportHash } = await loadLocked(db, id);
  // Kế toán nhận bản tổng hợp: không có chi tiết công việc và minh chứng của nhân viên
  const summary = !canReadDept(ctx.user, meta.d);
  const stored = summary ? `${format}-s` : format;
  const key = `reports/${payload.reportCode}-${reportHash.slice(0, 12)}${summary ? "-tonghop" : ""}.${format}`;
  const file = path.join(path.resolve(env.uploadDir), key);

  // Xuất lại phải cho đúng tệp đã phát hành lần đầu
  const [first] = await db
    .select()
    .from(reportExports)
    .where(and(eq(reportExports.reportVersionId, id), eq(reportExports.exportFormat, stored)))
    .orderBy(reportExports.exportedAt)
    .limit(1);
  let data: Buffer | null = first ? await readFile(file).catch(() => null) : null;
  if (data && sha256(data) !== first!.sha256) data = null;
  if (!data) {
    const made = await (format === "pdf" ? officialPdf(payload, reportHash, summary) : format === "xlsx" ? officialXlsx(payload, reportHash, summary) : officialCsv(payload, reportHash));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, made, { mode: 0o600 });
    data = made;
  }
  const fileHash = sha256(data);
  await db.transaction(async (tx) => {
    await tx.insert(reportExports).values({ reportVersionId: id, exportFormat: stored, storageKey: key, sha256: fileHash, exportedBy: ctx.user.id });
    await audit(tx, ctx, { entity: "monthly_report", entityId: id, departmentId: report.departmentId, action: "EXPORT", new: { reportCode: payload.reportCode, format, fileSha256: fileHash } });
  });
  return { name: `${payload.reportCode}.${format}`, mime: MIME[format], data, sha256: fileHash };
}

async function officialCsv(p: ReportPayload, hash: string) {
  const s = p.sheet;
  const head = [
    "employee_code", "full_name", "department_code", "position", "month", "target_points", "assigned_points", "awarded_points",
    "bonus_kpi_points", "penalty_kpi_points", "kpi_score", "grade", "report_version", "approved_by", "approved_at", "report_sha256",
  ];
  return Buffer.from(
    toCsv(
      head,
      s.rows.map((r) => [
        r.employeeCode, r.fullName, s.departmentCode, r.jobTitle, s.month, plain(r.target), plain(r.assignedPoints), plain(r.awardedPoints),
        plain(r.bonus), plain(r.penalty), plain(r.kpi), r.evaluation === "NOT_EVALUATED_VALID_ABSENCE" ? r.evaluation : r.grade, p.reportCode, p.approvedBy, p.approvedAt, hash,
      ]),
    ),
  );
}

async function officialXlsx(p: ReportPayload, hash: string, summary: boolean) {
  const s = p.sheet;
  const wb = new ExcelJS.Workbook();
  wb.created = wb.modified = new Date(p.approvedAt);
  const pageSetup = { paperSize: 9, orientation: "landscape" as const, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const a = wb.addWorksheet("Tong_hop", { pageSetup });
  if (p.mode === "DEMO") a.addRow(["DEMO – DỮ LIỆU GIẢ LẬP, KHÔNG DÙNG TÍNH LƯƠNG"]).font = { bold: true, color: { argb: "FFC00000" } };
  a.addRow([p.companyName ?? ""]).font = { bold: true };
  a.addRow([`BẢNG TỔNG HỢP KPI THÁNG ${fmtMonth(s.month)} – BỘ PHẬN ${s.departmentName.toUpperCase()}`]).font = { bold: true, size: 14 };
  a.addRow([`Mã báo cáo: ${p.reportCode} | Trạng thái: ĐÃ KHÓA (OFFICIAL_LOCKED) | Người lập: ${p.preparedBy} (${fmtDateTime(p.preparedAt)}) | Người duyệt: ${p.approvedBy} (${fmtDateTime(p.approvedAt)})`]);
  a.addRow([]);
  addTable(
    a,
    [
      { key: "stt", label: "STT", width: 6 },
      { key: "code", label: "Mã nhân viên", width: 14 },
      { key: "name", label: "Họ tên", width: 26 },
      { key: "dept", label: "Bộ phận", width: 14 },
      { key: "job", label: "Chức danh", width: 24 },
      { key: "count", label: "Số việc", width: 8 },
      { key: "G", label: "Điểm giao G", type: "num" },
      { key: "A", label: "Điểm đạt A", type: "num" },
      { key: "T", label: "Điểm tối thiểu T", type: "num" },
      { key: "raw", label: "Tỷ lệ A/T (%)", type: "num" },
      { key: "bonus", label: "Điểm cộng", type: "num" },
      { key: "penalty", label: "Điểm trừ", type: "num" },
      { key: "kpi", label: "KPI cuối (%)", type: "num" },
      { key: "grade", label: "Xếp loại", width: 10 },
      { key: "note", label: "Ghi chú ngoại lệ", width: 40 },
    ],
    s.rows.map((r, i) => ({
      stt: i + 1, code: r.employeeCode, name: r.fullName, dept: s.departmentName, job: r.jobTitle, count: r.taskCount, G: r.assignedPoints, A: r.awardedPoints,
      T: r.target, raw: r.rawRate, bonus: r.bonus, penalty: r.penalty, kpi: r.kpi, grade: gradeText(r), note: notes(r, p),
    })),
  );
  a.addRow([]);
  a.addRow([`Tổng số: ${s.totals.employees} | A: ${s.totals.A} | B: ${s.totals.B} | C: ${s.totals.C}`]).font = { bold: true };

  if (summary) {
    addTable(wb.addWorksheet("Tham_so_phien_ban", { pageSetup }), [{ key: "k", label: "Tham số", width: 36 }, { key: "v", label: "Giá trị", width: 90 }], params(p, hash));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  const b = wb.addWorksheet("Chi_tiet", { pageSetup, views: [{ state: "frozen", ySplit: 1 }] });
  addTable(
    b,
    [
      { key: "code", label: "Mã nhân viên", width: 14 },
      { key: "name", label: "Họ tên", width: 24 },
      { key: "job", label: "Mã việc", width: 10 },
      { key: "v", label: "Phiên bản mã", width: 10 },
      { key: "title", label: "Công việc", width: 44 },
      { key: "unit", label: "Đơn vị", width: 16 },
      { key: "D", label: "Độ khó D", width: 8 },
      { key: "F", label: "Hệ số quy đổi", type: "num" },
      { key: "U", label: "Số đơn vị U", type: "num" },
      { key: "Q", label: "Quy mô Q", type: "num" },
      { key: "S", label: "Tỷ phần", type: "num" },
      { key: "R", label: "Nghiệm thu R", type: "num" },
      { key: "G", label: "Điểm giao", type: "num" },
      { key: "A", label: "Điểm đạt", type: "num" },
      { key: "status", label: "Trạng thái", width: 22 },
      { key: "by", label: "Người nghiệm thu", width: 22 },
      { key: "at", label: "Thời điểm nghiệm thu", type: "datetime", width: 18 },
    ],
    s.rows.flatMap((r) =>
      r.tasks.map((t) => ({
        code: r.employeeCode, name: r.fullName, job: t.jobCode, v: t.jobVersion, title: t.title, unit: t.unit, D: t.complexity, F: t.pointFactor, U: t.unitQuantity,
        Q: t.scaleFactor, S: t.allocationShare, R: t.rate, G: t.assignedPoints, A: t.awardedPoints, status: statusText(t), by: reviewerText(t), at: t.reviewedAt,
      })),
    ),
  );

  addTable(
    wb.addWorksheet("Tham_so_phien_ban", { pageSetup }),
    [
      { key: "k", label: "Tham số", width: 36 },
      { key: "v", label: "Giá trị", width: 90 },
    ],
    params(p, hash),
  );
  addTable(
    wb.addWorksheet("Ngoai_le", { pageSetup }),
    [
      { key: "code", label: "Mã nhân viên", width: 14 },
      { key: "name", label: "Họ tên", width: 24 },
      { key: "kind", label: "Loại", width: 24 },
      { key: "value", label: "Giá trị", width: 24 },
      { key: "reason", label: "Lý do / căn cứ", width: 50 },
      { key: "decision", label: "Quyết định", width: 50 },
      { key: "by", label: "Người quyết định", width: 22 },
    ],
    s.rows.flatMap((r) => [
      ...r.exceptions.map((x) => ({
        code: r.employeeCode,
        name: r.fullName,
        kind: `Ngoại lệ: ${EXCEPTION_TYPE[x.type]}`,
        value: x.resolution ? `${RESOLUTION[x.resolution]}${x.resolution === "ADJUST_TARGET" ? ` ${fmtNum(x.oldTarget)} → ${fmtNum(x.newTarget)}` : ""}` : null,
        reason: x.reason,
        decision: `${EXCEPTION_STATUS[x.status]}: ${x.decision ?? ""}`,
        by: x.decidedBy,
      })),
      ...r.adjustments.map((x) => ({ code: r.employeeCode, name: r.fullName, kind: ADJUSTMENT_KIND[x.kind], value: fmtNum(x.amount), reason: `${x.reason} (căn cứ: ${x.sourceRef})`, decision: "Đã duyệt", by: x.approvedBy })),
    ]),
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const statusText = (t: ScoreRow["tasks"][number]) => (t.cancellationKind ? `Đã hủy – ${CANCEL_KIND[t.cancellationKind]}` : (TASK_STATUS[t.status] ?? t.status));

function params(p: ReportPayload, hash: string) {
  const s = p.sheet;
  const codes = [...new Set(s.rows.flatMap((r) => r.tasks.map((t) => `${t.jobCode} v${t.jobVersion}`)))].sort();
  const rows: [string, string][] = [
    ["Mã báo cáo", p.reportCode],
    ["Kỳ đánh giá", s.month],
    ["Chính sách KPI", `${s.policy.code} – phiên bản ${s.policy.versionNo}, hiệu lực từ ${s.policy.effectiveFromMonth}`],
    ["Công thức", isKpi7(p) ? "Điểm giao = D × 2 × Q × tỷ phần; Điểm đạt = Điểm giao × R; KPI = A / T × 100" : "Điểm giao = D × hệ số quy đổi × U × Q × tỷ phần; Điểm đạt = Điểm giao × R; KPI = A / T × 100 + cộng − trừ"],
    ["Ngưỡng xếp loại", `A: từ ${fmtNum(s.policy.aMin)}% trở lên; B: từ ${fmtNum(s.policy.bMin)}% đến dưới ${fmtNum(s.policy.aMin)}%; C: dưới ${fmtNum(s.policy.bMin)}%`],
    ["Giới hạn cộng / trừ", `+${fmtNum(s.policy.bonusCap)} / −${fmtNum(s.policy.penaltyCap)}`],
    ["Phiên bản mã công việc đã dùng", codes.join(", ") || "—"],
    ["Bản thay thế cho", p.replacesReportCode ? `${p.replacesReportCode} (lý do: ${p.revisionReason})` : "—"],
    ["Nhận xét của phụ trách", p.managerNote ?? "—"],
    ["Ghi chú phê duyệt", p.approvalNote ?? "—"],
    ["SHA-256 dữ liệu báo cáo", hash],
  ];
  return rows.map(([k, v]) => ({ k, v }));
}

const right = (text: string): TableCell => ({ text, alignment: "right" });
const mid = (text: string, bold = false): TableCell => ({ text, alignment: "center", bold });

async function officialPdf(p: ReportPayload, hash: string, summary: boolean) {
  const s = p.sheet;
  const heads = ["STT", "Mã NV", "Họ tên", "Chức danh", "Số việc", "Điểm giao\nG", "Điểm đạt\nA", "Tối thiểu\nT", "Tỷ lệ\nA/T (%)", "Cộng", "Trừ", "KPI\ncuối (%)", "Loại", "Ghi chú ngoại lệ", "Xác nhận"];
  const sign = (role: string, who: string): Content => ({
    stack: [
      { text: role, bold: true },
      { text: "(Ký, ghi rõ họ tên)", italics: true, fontSize: 7 },
      { text: who, margin: [0, 38, 0, 0], bold: true },
    ],
    alignment: "center",
  });
  const line = (text: string): Content => ({ text, margin: [0, 3, 0, 0] });
  return renderPdf({
    ...page(p.mode === "DEMO", `${p.reportCode} · SHA-256: ${hash} · Kết quả KPI đã khóa; không phải bảng tính lương.`),
    info: { title: p.reportCode, creationDate: new Date(p.approvedAt) },
    content: [
      {
        fontSize: 8.5,
        columns: [
          { text: p.companyName ?? "", bold: true },
          { text: `Mã báo cáo: ${p.reportCode}\nTrạng thái: ĐÃ KHÓA`, alignment: "right" },
        ],
      },
      { text: `BẢNG TỔNG HỢP KPI THÁNG ${fmtMonth(s.month)}`, bold: true, fontSize: 14, alignment: "center", margin: [0, 4, 0, 2] },
      { text: `Bộ phận: ${s.departmentName}`, alignment: "center", fontSize: 10, margin: [0, 0, 0, 6] },
      {
        fontSize: 8,
        margin: [0, 0, 0, 6],
        columns: [
          {
            text: `Chính sách: ${s.policy.code} v${s.policy.versionNo}\nNgưỡng: A từ ${fmtNum(s.policy.aMin)}; B từ ${fmtNum(s.policy.bMin)}; C dưới ${fmtNum(s.policy.bMin)} · Cộng tối đa ${fmtNum(s.policy.bonusCap)}, trừ tối đa ${fmtNum(s.policy.penaltyCap)}`,
          },
          { text: `Người lập: ${p.preparedBy} – ${fmtDateTime(p.preparedAt)}\nNgười duyệt: ${p.approvedBy} – ${fmtDateTime(p.approvedAt)}`, alignment: "right" },
        ],
      },
      {
        layout: tableLayout,
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [18, 52, 92, 72, 26, 40, 40, 40, 38, 26, 26, 40, 34, "*", 44],
          body: [
            heads.map(th),
            ...s.rows.map((r, i): TableCell[] => [
              mid(String(i + 1)),
              { text: r.employeeCode },
              { text: r.fullName },
              { text: r.jobTitle },
              mid(String(r.taskCount)),
              right(fmt(r.assignedPoints)),
              right(fmt(r.awardedPoints)),
              right(fmt(r.target)),
              right(fmtKpi(r.rawRate)),
              right(fmt(r.bonus)),
              right(fmt(r.penalty)),
              right(fmtKpi(r.kpi)),
              mid(gradeText(r) ?? "", true),
              { text: notes(r, p) },
              { text: "" },
            ]),
          ],
        },
      },
      {
        margin: [0, 6, 0, 0],
        fontSize: 8,
        text: `Tổng số nhân viên: ${s.totals.employees}  ·  Loại A: ${s.totals.A}  ·  Loại B: ${s.totals.B}  ·  Loại C: ${s.totals.C}  ·  Mục tiêu chưa duyệt: ${s.totals.missingTarget}  ·  Việc tồn đọng: ${s.totals.pendingTasks}  ·  Khiếu nại còn mở: ${s.totals.openAppeals}`,
      },
      ...(p.replacesReportCode ? [line(`Thay thế báo cáo ${p.replacesReportCode}. Lý do: ${p.revisionReason}`)] : []),
      ...(p.managerNote ? [line(`Nhận xét của phụ trách: ${p.managerNote}`)] : []),
      {
        unbreakable: true,
        margin: [0, 12, 0, 0],
        fontSize: 8.5,
        columns: [sign("NGƯỜI LẬP", p.preparedBy), sign("KẾ TOÁN TIẾP NHẬN", ""), sign("NGƯỜI PHÊ DUYỆT", p.approvedBy)],
      },
      ...(summary ? [] : taskAppendix(s.rows)),
    ],
  });
}

function taskAppendix(rows: ScoreRow[]): Content[] {
  const list = rows.flatMap((r) => r.tasks.map((t) => ({ r, t })));
  if (!list.length) return [];
  return [
    { text: "PHỤ LỤC – CHI TIẾT CÔNG VIỆC", bold: true, fontSize: 11, pageBreak: "before", margin: [0, 0, 0, 6] },
    {
      layout: tableLayout,
      fontSize: 7,
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [52, 78, 34, "*", 54, 14, 24, 22, 34, 28, 36, 36, 72, 46],
        body: [
          ["Mã NV", "Họ tên", "Mã việc", "Công việc", "Đơn vị", "D", "U", "Q", "Tỷ phần", "R", "Giao", "Đạt", "Người nghiệm thu", "Ngày"].map(th),
          ...list.map(({ r, t }): TableCell[] => [
            { text: r.employeeCode },
            { text: r.fullName },
            { text: t.jobCode },
            { text: t.cancellationKind ? `${t.title} (${statusText(t)})` : t.title },
            { text: t.unit },
            right(String(t.complexity)),
            right(fmtNum(t.unitQuantity)),
            right(fmtNum(t.scaleFactor)),
            right(fmtRate(t.allocationShare)),
            right(fmtRate(t.rate)),
            right(fmt(t.assignedPoints)),
            right(fmt(t.awardedPoints)),
            { text: t.reviewer ?? "" },
            { text: t.reviewedAt ? fmtDate(t.reviewedAt) : "" },
          ]),
        ],
      },
    },
  ];
}

/* ---------- Báo cáo quản trị ---------- */
export const REPORT_KINDS = ["weekly-progress", "monthly-kpi", "grades", "overdue", "pending-reviews", "appeals"] as const;
export const zManagement = z.object({
  kind: z.enum(REPORT_KINDS),
  departmentId: z.guid().optional(),
  month: zMonth.default(() => vnMonth()),
  weekStart: zDate.default(() => weekStartOf(vnDate())),
  format: z.enum(["json", "pdf", "xlsx", "csv"]).default("json"),
});
type ManagementQuery = z.output<typeof zManagement>;

export async function managementReport(ctx: Ctx, q: ManagementQuery): Promise<{ table: TableData; file?: FileOut }> {
  if (q.departmentId) assertReadDept(ctx.user, q.departmentId);
  const table = await buildManagement(ctx, q);
  if (q.format === "json") return { table };
  const period = q.kind === "weekly-progress" ? weekStartOf(q.weekStart) : q.month;
  return { table, file: await renderTable(table, q.format, env.isDemo, `${q.kind}-${period}`) };
}

type Dec = ReturnType<typeof sumDec>;
const isOpen = (status: string) => !(DONE_FOR_DUE as readonly string[]).includes(status);

async function buildManagement(ctx: Ctx, q: ManagementQuery): Promise<TableData> {
  const scope = readableDeptIds(ctx.user);
  const depts = q.departmentId ? [q.departmentId] : scope;
  const inScope = depts ? (depts.length ? inArray(workPackages.departmentId, depts) : sql`false`) : undefined;
  const made = `Lập lúc ${fmtDateTime(new Date())} bởi ${ctx.user.displayName}`;
  const period = `Kỳ ${fmtMonth(q.month)}`;
  const tasks = (f: z.input<typeof zTaskQuery>) => taskRows(getDb(), [inScope, eq(workPackages.publishState, "PUBLISHED"), ...taskFilters(zTaskQuery.parse(f))], { limit: 5000 });

  if (q.kind === "monthly-kpi" || q.kind === "grades") {
    const all = (await monthOverview(ctx, q.month)).filter((d) => !q.departmentId || d.departmentId === q.departmentId);
    if (q.kind === "grades")
      return {
        title: "Xếp loại ABC theo bộ phận",
        subtitle: [`${period} – số A/B/C chỉ công bố với kỳ đã khóa`, made],
        columns: [
          { key: "dept", label: "Bộ phận", width: 26 },
          { key: "state", label: "Trạng thái", width: 18 },
          { key: "n", label: "Nhân viên", type: "num" },
          { key: "A", label: "Loại A", type: "num" },
          { key: "B", label: "Loại B", type: "num" },
          { key: "C", label: "Loại C", type: "num" },
          { key: "code", label: "Mã báo cáo", width: 26 },
        ],
        rows: all.map((d) => ({
          dept: d.departmentName,
          state: d.isOfficial ? "Đã khóa" : "Chưa khóa",
          n: d.totals.employees,
          ...(d.isOfficial ? { A: d.totals.A, B: d.totals.B, C: d.totals.C, code: d.report?.reportCode } : {}),
        })),
      };
    return {
      title: "KPI tháng theo nhân viên",
      subtitle: [`${period} – dòng "Dự kiến" chưa phải kết quả chính thức`, "Mục tiêu và tính chất công việc khác nhau giữa các vị trí; không dùng điểm thô để so sánh cá nhân.", made],
      columns: [
        { key: "dept", label: "Bộ phận", width: 16 },
        { key: "code", label: "Mã NV", width: 14 },
        { key: "name", label: "Họ tên", width: 26 },
        { key: "job", label: "Chức danh", width: 26 },
        { key: "T", label: "Tối thiểu T", type: "num" },
        { key: "G", label: "Giao G", type: "num" },
        { key: "A", label: "Đạt A", type: "num" },
        { key: "bonus", label: "Cộng", type: "num" },
        { key: "penalty", label: "Trừ", type: "num" },
        { key: "kpi", label: "KPI (%)", type: "num" },
        { key: "grade", label: "Loại", width: 8 },
        { key: "state", label: "Trạng thái", width: 14 },
      ],
      rows: all.flatMap((d) =>
        d.sheet.rows.map((r) => ({
          dept: d.departmentName, code: r.employeeCode, name: r.fullName, job: r.jobTitle, T: r.target, G: r.assignedPoints, A: r.awardedPoints, bonus: r.bonus, penalty: r.penalty,
          kpi: r.kpi && new Decimal(r.kpi).toFixed(2, Decimal.ROUND_DOWN), grade: gradeText(r) ?? "", state: d.isOfficial ? "Chính thức" : "Dự kiến",
        })),
      ),
    };
  }

  if (q.kind === "weekly-progress") {
    const week = weekStartOf(q.weekStart);
    const groups = new Map<string, { dept: string; code: string; name: string; st: string[]; late: number; G: Dec; A: Dec }>();
    for (const p of await tasks({ weekStart: week }))
      for (const a of p.assignments) {
        const k = `${p.departmentId}:${a.employeeId}`;
        const g = groups.get(k) ?? { dept: p.departmentName, code: a.employeeCode, name: a.fullName, st: [], late: 0, G: new Decimal(0), A: new Decimal(0) };
        g.st.push(a.status);
        if (p.dueAt < new Date() && isOpen(a.status)) g.late++;
        if (a.status !== "DA_HUY") g.G = g.G.plus(a.assignedPoints);
        if (a.status === "DA_NGHIEM_THU") g.A = g.A.plus(a.awardedPoints ?? 0);
        groups.set(k, g);
      }
    return {
      title: "Tiến độ công việc tuần",
      subtitle: [`${isoWeekLabel(week)} (${fmtDate(week)} – ${fmtDate(addDays(week, 6))})`, made],
      columns: [
        { key: "dept", label: "Bộ phận", width: 16 },
        { key: "code", label: "Mã NV", width: 14 },
        { key: "name", label: "Họ tên", width: 26 },
        { key: "total", label: "Tổng việc", type: "num" },
        { key: "todo", label: "Chưa làm", type: "num" },
        { key: "doing", label: "Đang làm", type: "num" },
        { key: "hold", label: "Chờ/Tạm dừng", type: "num" },
        { key: "wait", label: "Chờ nghiệm thu", type: "num" },
        { key: "done", label: "Đã nghiệm thu", type: "num" },
        { key: "cancel", label: "Đã hủy", type: "num" },
        { key: "late", label: "Quá hạn", type: "num" },
        { key: "G", label: "Điểm giao", type: "num" },
        { key: "A", label: "Điểm đạt", type: "num" },
      ],
      rows: [...groups.values()]
        .sort((a, b) => a.dept.localeCompare(b.dept, "vi") || a.code.localeCompare(b.code))
        .map((g) => {
          const c = (...s: string[]) => g.st.filter((x) => s.includes(x)).length;
          return {
            dept: g.dept, code: g.code, name: g.name, total: g.st.length, todo: c("CHUA_THUC_HIEN"), doing: c("DANG_THUC_HIEN"), hold: c("CHO_XU_LY", "TAM_DUNG"), wait: c("CHO_NGHIEM_THU"),
            done: c("DA_NGHIEM_THU"), cancel: c("DA_HUY"), late: g.late, G: g.G.toFixed(), A: g.A.toFixed(),
          };
        }),
    };
  }

  if (q.kind === "appeals") {
    const { items } = await listAppeals(ctx, { month: q.month });
    return {
      title: "Khiếu nại KPI",
      subtitle: [period, made],
      columns: [
        { key: "code", label: "Mã", width: 16 },
        { key: "dept", label: "Bộ phận", width: 16 },
        { key: "name", label: "Nhân viên", width: 22 },
        { key: "subject", label: "Nội dung", width: 36 },
        { key: "reason", label: "Lý do", width: 46 },
        { key: "status", label: "Trạng thái", width: 18 },
        { key: "at", label: "Ngày gửi", type: "datetime", width: 16 },
        { key: "due", label: "Hạn xử lý", type: "datetime", width: 16 },
        { key: "result", label: "Kết quả", width: 36 },
      ],
      rows: items
        .filter((a) => !q.departmentId || a.departmentId === q.departmentId)
        .map((a) => ({
          code: a.code, dept: a.departmentName, name: a.fullName, subject: a.taskTitle ?? `KPI tháng ${fmtMonth(a.performanceMonth)}`, reason: a.reason,
          status: APPEAL_STATUS[a.status], at: a.createdAt.toISOString(), due: a.dueAt?.toISOString(), result: a.decisionText,
        })),
    };
  }

  const overdue = q.kind === "overdue";
  const list = await tasks(overdue ? { month: q.month, overdue: "1" } : { month: q.month, status: "CHO_NGHIEM_THU" });
  return {
    title: overdue ? "Công việc quá hạn" : "Công việc chờ nghiệm thu",
    subtitle: [period, made],
    columns: [
      { key: "dept", label: "Bộ phận", width: 16 },
      { key: "job", label: "Mã việc", width: 10 },
      { key: "title", label: "Công việc", width: 46 },
      { key: "name", label: "Người thực hiện", width: 26 },
      { key: "priority", label: "Ưu tiên", width: 12 },
      { key: "due", label: "Hạn", type: "datetime", width: 16 },
      { key: "sub", label: "Ngày nộp", type: "datetime", width: 16 },
      { key: "status", label: "Trạng thái", width: 18 },
      { key: "days", label: overdue ? "Số ngày trễ" : "Số ngày chờ", type: "num" },
      { key: "G", label: "Điểm giao", type: "num" },
    ],
    rows: list.flatMap((p) =>
      p.assignments
        .filter((a) => (overdue ? isOpen(a.status) : a.status === "CHO_NGHIEM_THU"))
        .map((a) => ({
          dept: p.departmentName, job: p.jobCode, title: p.title, name: a.fullName, priority: PRIORITY[p.priority], due: p.dueAt.toISOString(), sub: a.submittedAt?.toISOString(),
          status: TASK_STATUS[a.status], days: Math.floor((Date.now() - (overdue ? p.dueAt : a.submittedAt!).getTime()) / 86_400_000), G: a.assignedPoints,
        })),
    ),
  };
}
