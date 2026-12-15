/** Khóa kỳ bộ phận–tháng và các quyết định cấu hình BLOCK-xx. */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import { appSettings, employees, groupMemberships, monthlyReports, users } from "@/db/schema";
import { MONTH_RE } from "@/domain/constants";
import { addDays, addMonths, type MonthRule } from "@/domain/time";
import { conflict, invalid, notFound } from "@/lib/errors";
import { zOptText } from "../api";
import { audit } from "../audit";
import { approvalReason, assertApprover } from "../authz";
import type { Ctx } from "../session";

/** Khóa tuần tự mọi thao tác ảnh hưởng điểm của một bộ phận trong một tháng. */
export const lockPeriod = (tx: Conn, departmentId: string, month: string) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${departmentId}:${month}`}, 0))`);

export async function periodState(conn: Conn, departmentId: string, month: string) {
  const rows = await conn
    .select({
      id: monthlyReports.id,
      status: monthlyReports.status,
      version: monthlyReports.reportVersion,
      code: monthlyReports.reportCode,
    })
    .from(monthlyReports)
    .where(
      and(
        eq(monthlyReports.departmentId, departmentId),
        eq(monthlyReports.performanceMonth, month),
        inArray(monthlyReports.status, ["DRAFT", "SUBMITTED", "RETURNED", "LOCKED"]),
      ),
    )
    .orderBy(desc(monthlyReports.reportVersion));
  const working = rows.find((r) => r.status !== "LOCKED") ?? null;
  const lockedReport = rows.find((r) => r.status === "LOCKED") ?? null;
  // Có bản hiệu chỉnh đang mở (do lãnh đạo lập, có lý do) thì kỳ được mở có kiểm soát.
  return { working, lockedReport, isLocked: !!lockedReport && !working, isSubmitted: working?.status === "SUBMITTED" };
}

/**
 * Gọi trong giao dịch trước khi ghi dữ liệu ảnh hưởng điểm tháng.
 * allowSubmitted: thao tác thuộc thẩm quyền lãnh đạo khi bảng đã trình duyệt.
 */
export async function assertPeriodWritable(tx: Conn, departmentId: string, month: string, allowSubmitted = false) {
  await lockPeriod(tx, departmentId, month);
  const s = await periodState(tx, departmentId, month);
  if (s.isLocked)
    throw conflict(
      "PERIOD_LOCKED",
      `Kỳ ${month} đã khóa (${s.lockedReport!.code}). Lãnh đạo phải lập bản hiệu chỉnh trước khi thay đổi dữ liệu.`,
    );
  if (s.isSubmitted && !allowSubmitted)
    throw conflict("PERIOD_SUBMITTED", `Bảng KPI kỳ ${month} đã trình lãnh đạo. Cần được trả lại trước khi thay đổi.`);
}

type Membership = { employeeId: string; departmentId: string; effectiveFrom: string; effectiveUntil: string | null };
/** Nhóm của nhân viên tại một ngày. Trước lần ghi nhận đầu tiên thì lấy nhóm đầu tiên đã biết. */
export function departmentOn(list: Membership[], date: string, fallback: string) {
  const sorted = [...list].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return (sorted.filter((m) => m.effectiveFrom <= date).at(-1) ?? sorted[0])?.departmentId ?? fallback;
}
/** Ngày cuối tháng YYYY-MM-DD */
export const monthEnd = (month: string) => addDays(`${addMonths(month, 1)}-01`, -1);

/** Nhóm chịu trách nhiệm KPI tháng của từng người: nhóm tại ngày cuối tháng. */
export async function departmentsOfMonth(conn: Conn, employeeIds: string[], month: string) {
  if (!employeeIds.length) return new Map<string, string>();
  const [staff, list] = [
    await conn.select({ id: employees.id, d: employees.departmentId }).from(employees).where(inArray(employees.id, employeeIds)),
    await conn.select().from(groupMemberships).where(inArray(groupMemberships.employeeId, employeeIds)).orderBy(asc(groupMemberships.effectiveFrom)),
  ];
  return new Map(staff.map((e) => [e.id, departmentOn(list.filter((m) => m.employeeId === e.id), monthEnd(month), e.d)]));
}

/** Việc liên nhóm ảnh hưởng điểm ở nhiều nhóm: khóa và kiểm tra kỳ của mọi nhóm liên quan, theo thứ tự cố định để tránh khóa chéo. */
export async function assertPeriodsWritable(tx: Conn, departmentId: string | null, employeeIds: string[], month: string, allowSubmitted = false) {
  const ids = new Set([...(await departmentsOfMonth(tx, employeeIds, month)).values(), ...(departmentId ? [departmentId] : [])]);
  for (const id of [...ids].sort()) await assertPeriodWritable(tx, id, month, allowSubmitted);
}

/* ---------- Thiết lập trước vận hành ---------- */
interface SettingDef {
  label: string;
  decision: string;
  help: string;
  schema: z.ZodType<string | number | boolean>;
  /** Phải được duyệt trước khi khóa kỳ chính thức đầu tiên */
  requiredForLock: boolean;
}
const days = z.coerce.number().int().min(1).max(60);
export const SETTING_DEFS = {
  company_name: {
    label: "Tên đơn vị trên báo cáo",
    decision: "—",
    help: "In ở đầu bảng KPI gửi Kế toán.",
    schema: z.string().trim().min(2).max(200),
    requiredForLock: false,
  },
  pilot_start_month: {
    label: "Tháng bắt đầu chạy thử (2 tháng)",
    decision: "BLOCK-04",
    help: "Không thể khóa kỳ trước tháng này.",
    schema: z.string().regex(MONTH_RE, "Dạng YYYY-MM"),
    requiredForLock: true,
  },
  performance_month_rule: {
    label: "Việc giao nhau qua hai tháng ghi điểm vào",
    decision: "BLOCK-06",
    help: "Đề xuất kỹ thuật: tháng của ngày kết thúc công việc.",
    schema: z.enum(["END_DATE", "START_DATE"]),
    requiredForLock: true,
  },
  custom_share_enabled: {
    label: "Cho phép chia tỷ phần khác chia đều",
    decision: "BLOCK-08",
    help: "Chưa duyệt thì việc nhóm luôn chia đều.",
    schema: z.boolean(),
    requiredForLock: false,
  },
  appeal_submit_days: {
    label: "Hạn nộp khiếu nại (ngày kể từ khi có kết quả)",
    decision: "BLOCK-07",
    help: "Để trống: chưa giới hạn thời gian.",
    schema: days,
    requiredForLock: false,
  },
  appeal_resolve_days: {
    label: "Hạn giải quyết khiếu nại (ngày)",
    decision: "BLOCK-07",
    help: "Dùng để nhắc việc và báo cáo quá hạn.",
    schema: days,
    requiredForLock: false,
  },
  recurring_draft_enabled: {
    label: "Tự tạo việc nháp tuần sau từ mẫu định kỳ",
    decision: "OPEN-07",
    help: "Chạy từ chiều thứ Bảy. Việc tạo ra luôn là nháp, trưởng phòng duyệt mới giao.",
    schema: z.boolean(),
    requiredForLock: false,
  },
  auto_accept_hours: {
    label: "Tự nghiệm thu việc định kỳ sau (giờ, kể từ hạn)",
    decision: "OPEN-07",
    help: "Chỉ áp dụng với mã được phép, đã nộp kết quả và không có lỗi ghi nhận. Để trống: không tự nghiệm thu.",
    schema: z.coerce.number().int().min(1).max(720),
    requiredForLock: false,
  },
  vehicle_buffer_minutes: {
    label: "Thời gian đệm giữa hai lượt xe (phút)",
    decision: "OPEN-12",
    help: "Lịch sát nhau hơn mức này cần trưởng phòng ghi lý do. Để trống: không áp dụng thời gian đệm.",
    schema: z.coerce.number().int().min(0).max(480),
    requiredForLock: false,
  },
  vehicle_alert_days: {
    label: "Cảnh báo hạn giấy tờ, bảo dưỡng xe trước (ngày)",
    decision: "OPEN-12",
    help: "Mặc định kỹ thuật 30 ngày khi chưa chọn.",
    schema: z.coerce.number().int().min(1).max(120),
    requiredForLock: false,
  },
} satisfies Record<string, SettingDef>;
export type SettingKey = keyof typeof SETTING_DEFS;

export async function getSettings(conn: Conn = getDb()) {
  const rows = await conn.select().from(appSettings);
  const v = (k: SettingKey) => rows.find((r) => r.key === k)?.value ?? null;
  return {
    companyName: v("company_name") as string | null,
    pilotStartMonth: v("pilot_start_month") as string | null,
    monthRule: (v("performance_month_rule") ?? "END_DATE") as MonthRule,
    monthRuleConfirmed: v("performance_month_rule") !== null,
    customShareEnabled: v("custom_share_enabled") === true,
    appealSubmitDays: v("appeal_submit_days") as number | null,
    appealResolveDays: v("appeal_resolve_days") as number | null,
    recurringDraftEnabled: v("recurring_draft_enabled") === true,
    autoAcceptHours: v("auto_accept_hours") as number | null,
    vehicleBufferMinutes: (v("vehicle_buffer_minutes") ?? 0) as number,
    vehicleAlertDays: (v("vehicle_alert_days") ?? 30) as number,
  };
}

export async function listSettings() {
  const rows = await getDb()
    .select({ s: appSettings, approver: users.displayName })
    .from(appSettings)
    .leftJoin(users, eq(users.id, appSettings.approvedBy));
  return (Object.entries(SETTING_DEFS) as [SettingKey, SettingDef][]).map(([key, d]) => {
    const r = rows.find((x) => x.s.key === key);
    return {
      key,
      label: d.label,
      decision: d.decision,
      help: d.help,
      requiredForLock: d.requiredForLock,
      value: r?.s.value ?? null,
      pendingValue: r?.s.pendingValue ?? null,
      approvedBy: r?.approver ?? null,
      approvedAt: r?.s.approvedAt ?? null,
    };
  });
}

export const zSettingPut = z.object({ value: z.union([z.string(), z.number(), z.boolean()]) });
export const zDecision = z.object({ approve: z.boolean().default(true), reason: zOptText(1000) });

const settingDef = (key: string) => {
  if (!Object.hasOwn(SETTING_DEFS, key)) throw notFound("Thiết lập");
  return SETTING_DEFS[key as SettingKey] as SettingDef;
};

export async function proposeSetting(ctx: Ctx, key: string, raw: unknown) {
  const parsed = settingDef(key).schema.safeParse(raw);
  if (!parsed.success) throw invalid("INVALID_SETTING", parsed.error.issues[0]!.message);
  return getDb().transaction(async (tx) => {
    await tx
      .insert(appSettings)
      .values({ key, pendingValue: parsed.data, proposedBy: ctx.user.id })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { pendingValue: parsed.data, proposedBy: ctx.user.id, updatedAt: new Date() },
      });
    await audit(tx, ctx, { entity: "setting", action: "PROPOSE", new: { key, value: parsed.data } });
  });
}

export async function decideSetting(ctx: Ctx, key: string, input: z.output<typeof zDecision>) {
  assertApprover(ctx.user);
  settingDef(key);
  const reason = approvalReason(ctx.user, input.reason);
  return getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, key)).for("update");
    if (!row || row.pendingValue === null) throw conflict("NOTHING_PENDING", "Không có giá trị đang chờ duyệt.");
    if (input.approve && key === "performance_month_rule" && row.value !== null && row.value !== row.pendingValue) {
      const [locked] = await tx.select({ id: monthlyReports.id }).from(monthlyReports).where(eq(monthlyReports.status, "LOCKED")).limit(1);
      if (locked) throw conflict("PERIOD_LOCKED", "Đã có kỳ khóa theo nguyên tắc hiện tại; không thể đổi nguyên tắc ghi kỳ.");
    }
    await tx
      .update(appSettings)
      .set(
        input.approve
          ? { value: row.pendingValue, pendingValue: null, approvedBy: ctx.user.id, approvedAt: new Date(), updatedAt: new Date() }
          : { pendingValue: null, updatedAt: new Date() },
      )
      .where(eq(appSettings.key, key));
    await audit(tx, ctx, {
      entity: "setting",
      action: input.approve ? "APPROVE" : "REJECT",
      old: { key, value: row.value },
      new: { key, value: row.pendingValue },
      reason,
    });
  });
}
