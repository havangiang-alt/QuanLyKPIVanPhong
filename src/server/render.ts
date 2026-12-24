/** Dựng tệp PDF / XLSX / CSV từ bảng dữ liệu đã chuẩn bị sẵn; không tính lại điểm. */
import path from "node:path";
import ExcelJS from "exceljs";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { toCsv } from "@/lib/csv";
import { fmt, fmtDateTime } from "@/lib/labels";

export type ExportFormat = "pdf" | "xlsx" | "csv";
type Cell = string | number | null | undefined;
export interface Column {
  key: string;
  label: string;
  type?: "num" | "datetime";
  width?: number;
}
export interface TableData {
  title: string;
  subtitle: string[];
  columns: Column[];
  rows: Record<string, Cell>[];
}
export interface FileOut {
  name: string;
  mime: string;
  data: Buffer;
}
export const MIME: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
};

let ready = false;
/**
 * pdfmake chỉ nạp khi xuất PDF: thư viện này kéo theo fontkit bản ESM, nếu nạp sẵn ở đầu tệp
 * mà môi trường chạy không nạp được thì mọi báo cáo (cả xem bảng, XLSX, CSV) đều lỗi theo.
 */
export async function renderPdf(def: TDocumentDefinitions): Promise<Buffer> {
  const { default: pdfmake } = await import("pdfmake");
  if (!ready) {
    const dir = path.join(process.cwd(), "assets", "fonts");
    const f = (n: string) => path.join(dir, `Roboto-${n}.ttf`);
    pdfmake.setFonts({ Roboto: { normal: f("Regular"), bold: f("Medium"), italics: f("Italic"), bolditalics: f("MediumItalic") } });
    pdfmake.setUrlAccessPolicy(() => false);
    pdfmake.setLocalAccessPolicy((p) => path.resolve(p).startsWith(dir));
    ready = true;
  }
  return pdfmake.createPdf(def).getBuffer();
}

export const th = (text: string): TableCell => ({ text, bold: true, fillColor: "#e8eef5", alignment: "center" });
export const tableLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => "#9aa7b5",
  vLineColor: () => "#9aa7b5",
  paddingLeft: () => 3,
  paddingRight: () => 3,
  paddingTop: () => 2.5,
  paddingBottom: () => 2.5,
};
export const page = (isDemo: boolean, foot: string): Omit<TDocumentDefinitions, "content"> => ({
  pageSize: "A4",
  pageOrientation: "landscape",
  pageMargins: [24, 26, 24, 34],
  defaultStyle: { font: "Roboto", fontSize: 7.5 },
  ...(isDemo ? { watermark: { text: "DEMO – DỮ LIỆU GIẢ LẬP", opacity: 0.08, bold: true } } : {}),
  footer: (cur: number, total: number) => ({
    margin: [24, 8, 24, 0],
    fontSize: 6.5,
    color: "#555",
    columns: [{ text: foot, width: "*" }, { text: `Trang ${cur}/${total}`, alignment: "right", width: 60 }],
  }),
});

const blank = (v: Cell): v is null | undefined | "" => v === null || v === undefined || v === "";
const show = (c: Column, v: Cell) => (blank(v) ? "" : c.type === "num" ? fmt(v).replace(/,00$/, "") : c.type === "datetime" ? fmtDateTime(String(v)) : String(v));

/** Báo cáo quản trị chung (không phải bảng KPI chính thức gửi Kế toán). */
export async function renderTable(t: TableData, format: ExportFormat, isDemo: boolean, fileBase: string): Promise<FileOut> {
  const name = `${isDemo ? "DEMO-" : ""}${fileBase}.${format}`;
  if (format === "csv") {
    const rows = t.rows.map((r) => t.columns.map((c) => (c.type === "datetime" ? show(c, r[c.key]) : r[c.key])));
    return { name, mime: MIME.csv, data: Buffer.from(toCsv(t.columns.map((c) => c.label), rows)) };
  }
  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Bao_cao", { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.addRow([`${isDemo ? "[DEMO] " : ""}${t.title}`]).font = { bold: true, size: 14 };
    t.subtitle.forEach((s) => ws.addRow([s]));
    addTable(ws, t.columns, t.rows);
    return { name, mime: MIME.xlsx, data: Buffer.from(await wb.xlsx.writeBuffer()) };
  }
  const table: Content = t.rows.length
    ? {
        margin: [0, 8, 0, 0],
        layout: tableLayout,
        table: {
          headerRows: 1,
          // Cột chữ dài co giãn, cột số vừa nội dung
          widths: t.columns.map((c) => ((c.width ?? 0) >= 26 ? "*" : "auto")),
          body: [t.columns.map((c) => th(c.label)), ...t.rows.map((r) => t.columns.map((c): TableCell => ({ text: show(c, r[c.key]), alignment: c.type === "num" ? "right" : "left" })))],
        },
      }
    : { text: "Không có dữ liệu trong kỳ/phạm vi đã chọn.", italics: true, alignment: "center", margin: [0, 20, 0, 0] };
  const content: Content[] = [
    { text: t.title.toUpperCase(), bold: true, fontSize: 13, alignment: "center", margin: [0, 0, 0, 4] },
    ...t.subtitle.map((s): Content => ({ text: s, alignment: "center", fontSize: 8.5 })),
    table,
  ];
  return { name, mime: MIME.pdf, data: await renderPdf({ ...page(isDemo, "Báo cáo quản trị nội bộ – không dùng thay bảng KPI chính thức"), info: { title: t.title }, content }) };
}

export function addTable(ws: ExcelJS.Worksheet, columns: Column[], rows: TableData["rows"]) {
  const head = ws.addRow(columns.map((c) => c.label));
  head.font = { bold: true };
  head.alignment = { wrapText: true, vertical: "middle" };
  head.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
    c.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  });
  for (const r of rows) {
    // Số ghi dạng số để tính tiếp; chuỗi ghi dạng chuỗi nên không bị hiểu là công thức
    const row = ws.addRow(
      columns.map((c) => {
        const v = r[c.key];
        return blank(v) ? null : c.type === "num" ? Number(v) : c.type === "datetime" ? fmtDateTime(String(v)) : v;
      }),
    );
    columns.forEach((c, i) => {
      if (c.type === "num") row.getCell(i + 1).numFmt = "#,##0.00##";
      else row.getCell(i + 1).alignment = { wrapText: true, vertical: "top" };
    });
  }
  columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width ?? (c.type === "num" ? 12 : 18);
  });
}

export const fileResponse = (f: FileOut, headers: Record<string, string> = {}) =>
  new Response(new Uint8Array(f.data), {
    headers: { "Content-Type": f.mime, "Content-Disposition": `attachment; filename="${f.name}"`, "Cache-Control": "private, no-store", ...headers },
  });
