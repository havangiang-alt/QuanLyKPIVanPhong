/** Bộ đọc .xlsx tối giản (chỉ giá trị ô). ExcelJS lỗi với tệp nguồn có chú thích nên không dùng để đọc. */
import JSZip from "jszip";

const decode = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, e: string) => {
    const named: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
    return named[e] ?? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  });
const textOf = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1]!)).join("");
const attr = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const colIndex = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

const MAX_XML = 50_000_000;

export async function readXlsx(buf: Buffer): Promise<{ name: string; rows: string[][] }[]> {
  const zip = await JSZip.loadAsync(buf);
  let total = 0;
  const read = async (p: string) => {
    const s = (await zip.file(p)?.async("string")) ?? "";
    total += s.length;
    if (total > MAX_XML) throw new Error("XLSX quá lớn");
    return s;
  };
  const shared = [...(await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
  const rels = new Map(
    [...(await read("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\s([^>]*)\/?>/g)].map((m) => [attr(m[1]!, "Id"), attr(m[1]!, "Target")]),
  );
  const out: { name: string; rows: string[][] }[] = [];
  for (const m of (await read("xl/workbook.xml")).matchAll(/<sheet\s([^>]*?)\/?>/g)) {
    const target = rels.get(attr(m[1]!, "r:id"));
    if (!target) continue;
    const xml = await read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\s[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row: string[] = [];
      for (const c of (r[1] ?? "").matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(c[1]!, "t");
        const v = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
        row[colIndex(attr(c[1]!, "r") ?? "A1")] = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(c[2] ?? "") : decode(v);
      }
      rows.push(Array.from(row, (x) => x ?? ""));
    }
    out.push({ name: decode(attr(m[1]!, "name") ?? ""), rows });
  }
  return out;
}
