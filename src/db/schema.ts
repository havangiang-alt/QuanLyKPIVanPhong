import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  customType,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  APPEAL_STATUSES,
  type AppealStatus,
  APPROVAL_STATES,
  type ApprovalState,
  BOOKING_STATUSES,
  type BookingStatus,
  CALC_MODES,
  type CalcMode,
  CANCEL_KINDS,
  type CancelKind,
  DELIVERY_STATUSES,
  type DeliveryStatus,
  EMPLOYMENT_STATUSES,
  EVALUATION_STATUSES,
  type EvaluationStatus,
  EXCEPTION_TYPES,
  type ExceptionType,
  type PlanningMode,
  PRIORITIES,
  REPORT_STATUSES,
  type ReportStatus,
  type Role,
  ROLES,
  type Ruleset,
  TASK_STATUSES,
  type TaskStatus,
} from "../domain/constants";

/** Tiêu chí nghiệm thu; critical = không đạt thì không được chấm 100%. */
export type Criterion = { text: string; critical: boolean };
/** Ngưỡng áp dụng từng hệ số quy mô, theo khóa "1", "1.5", "2". */
export type ScaleRules = Record<string, string>;
export type GradeGuide = Record<string, string>;

const id = () => uuid().primaryKey().defaultRandom();
const ts = () => timestamp({ withTimezone: true });
const createdAt = () => ts().notNull().defaultNow();
const month = () => varchar({ length: 7 });
const points = () => numeric({ precision: 18, scale: 6 });
const oneOf = (col: AnyPgColumn, values: readonly string[]) =>
  sql`${col} IN (${sql.raw(values.map((v) => `'${v}'`).join(","))})`;
const monthOk = (col: AnyPgColumn) => sql`${col} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`;

/* ---------- A1. Cơ cấu & tài khoản ---------- */
export const departments = pgTable("departments", {
  id: id(),
  code: varchar({ length: 12 }).notNull().unique(),
  name: varchar({ length: 120 }).notNull(),
  sortOrder: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
  planningMode: varchar({ length: 12 }).$type<PlanningMode>().notNull().default("RECURRING"),
  /**
   * Nhóm đặc thù (ví dụ tạp vụ): hết ngày hạn mà nhân viên chưa nộp thì hệ thống tự hoàn thành 100%, trưởng phòng kiểm tra ngẫu nhiên.
   * NULL = không áp dụng. Chỉ áp dụng cho việc có hạn từ thời điểm bật, không đụng việc tồn trước đó.
   */
  autoCompleteSince: ts(),
  createdAt: createdAt(),
});

export const positions = pgTable(
  "positions",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    name: varchar({ length: 150 }).notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [unique().on(t.departmentId, t.name)],
);

export const employees = pgTable(
  "employees",
  {
    id: id(),
    employeeCode: varchar({ length: 30 }).notNull().unique(),
    fullName: varchar({ length: 200 }).notNull(),
    birthDate: date(),
    phone: varchar({ length: 35 }),
    email: varchar({ length: 320 }),
    jobTitle: varchar({ length: 150 }).notNull(),
    departmentId: uuid().notNull().references(() => departments.id),
    employmentStatus: varchar({ length: 25, enum: EMPLOYMENT_STATUSES }).notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index().on(t.departmentId, t.employmentStatus),
    check("employees_status_ck", oneOf(t.employmentStatus, EMPLOYMENT_STATUSES)),
  ],
);

/** Nhóm công việc theo thời gian: kỳ cũ luôn tính theo nhóm tại thời điểm đó. */
export const groupMemberships = pgTable(
  "group_memberships",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    departmentId: uuid().notNull().references(() => departments.id),
    effectiveFrom: date().notNull(),
    effectiveUntil: date(),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.employeeId, t.effectiveFrom),
    uniqueIndex("uq_current_membership").on(t.employeeId).where(sql`${t.effectiveUntil} IS NULL`),
    check("membership_dates_ck", sql`${t.effectiveUntil} IS NULL OR ${t.effectiveUntil} >= ${t.effectiveFrom}`),
  ],
);

export const users = pgTable("app_users", {
  id: id(),
  employeeId: uuid().unique().references(() => employees.id),
  login: varchar({ length: 320 }).notNull().unique(),
  displayName: varchar({ length: 200 }).notNull(),
  /** NULL = chưa kích hoạt (người dùng tự đặt mật khẩu qua liên kết một lần). */
  passwordHash: text(),
  isActive: boolean().notNull().default(true),
  forcePasswordChange: boolean().notNull().default(false),
  lastLoginAt: ts(),
  passwordChangedAt: ts(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid().notNull().references(() => users.id),
    roleKey: varchar({ length: 32 }).$type<Role>().notNull(),
    assignedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleKey] }), check("user_roles_ck", oneOf(t.roleKey, ROLES))],
);

export const userDepartmentScopes = pgTable(
  "user_department_scopes",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id),
    departmentId: uuid().notNull().references(() => departments.id),
    effectiveFrom: date().notNull(),
    effectiveUntil: date(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId),
    check("scope_dates_ck", sql`${t.effectiveUntil} IS NULL OR ${t.effectiveUntil} >= ${t.effectiveFrom}`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: char({ length: 64 }).primaryKey(),
    userId: uuid().notNull().references(() => users.id),
    expiresAt: ts().notNull(),
    ip: varchar({ length: 64 }),
    userAgent: varchar({ length: 300 }),
    createdAt: createdAt(),
    lastSeenAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const passwordTokens = pgTable("password_tokens", {
  tokenHash: char({ length: 64 }).primaryKey(),
  userId: uuid().notNull().references(() => users.id),
  expiresAt: ts().notNull(),
  usedAt: ts(),
  createdBy: uuid().references(() => users.id),
  createdAt: createdAt(),
});

export const rateLimits = pgTable("rate_limits", {
  key: varchar({ length: 200 }).primaryKey(),
  count: integer().notNull(),
  resetAt: ts().notNull(),
});

/* ---------- A2. Danh mục, chính sách, mục tiêu ---------- */
export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    departmentId: uuid().notNull().references(() => departments.id),
    category: varchar({ length: 120 }).notNull(),
    sourceOrder: integer(),
    isArchived: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.departmentId)],
);

export const jobVersions = pgTable(
  "job_versions",
  {
    id: id(),
    jobId: uuid().notNull().references(() => jobs.id),
    versionNo: integer().notNull(),
    name: varchar({ length: 300 }).notNull(),
    componentDescription: text().notNull(),
    unit: varchar({ length: 150 }).notNull(),
    nature: varchar({ length: 150 }),
    complexity: smallint().notNull(),
    acceptanceCriteria: text(),
    evidenceGuide: text(),
    exclusions: text(),
    eligiblePositions: text(),
    sourceStatus: text(),
    scopeConfirmed: boolean().notNull().default(false),
    /** LEGACY = kế thừa/duyệt theo quy chế cũ; KPI7 = được lãnh đạo duyệt trong phần mềm theo quy tắc 7 nhóm. */
    ruleset: varchar({ length: 8 }).$type<Ruleset>().notNull().default("LEGACY"),
    scaleUnit: varchar({ length: 200 }),
    scaleRules: jsonb().$type<ScaleRules>(),
    criteria: jsonb().$type<Criterion[]>().notNull().default([]),
    gradeGuide: jsonb().$type<GradeGuide>(),
    autoAccept: boolean().notNull().default(false),
    /** Điểm cần làm rõ trước khi duyệt, lấy từ bảng rà soát danh mục. */
    reviewNote: text(),
    changeReason: text(),
    approvalState: varchar({ length: 20 }).$type<ApprovalState>().notNull().default("DRAFT"),
    /** NULL ở bản kế thừa từ nguồn = có hiệu lực từ đầu; nguồn không ghi ngày hiệu lực. */
    effectiveFromMonth: month(),
    createdBy: uuid().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.jobId, t.versionNo),
    index().on(t.approvalState, t.effectiveFromMonth),
    check("job_versions_complexity_ck", sql`${t.complexity} BETWEEN 1 AND 5`),
    check("job_versions_state_ck", oneOf(t.approvalState, APPROVAL_STATES)),
    check("job_versions_month_ck", monthOk(t.effectiveFromMonth)),
    check("job_versions_ruleset_ck", sql`${t.ruleset} IN ('LEGACY','KPI7')`),
  ],
);

export const kpiPolicies = pgTable(
  "kpi_policies",
  {
    id: id(),
    policyCode: varchar({ length: 100 }).notNull(),
    versionNo: integer().notNull(),
    name: varchar({ length: 200 }).notNull(),
    effectiveFromMonth: month(),
    pointFactor: numeric({ precision: 8, scale: 4 }).notNull(),
    scaleFactors: jsonb().$type<string[]>().notNull(),
    acceptanceRates: jsonb().$type<string[]>().notNull(),
    aMin: numeric({ precision: 12, scale: 4 }).notNull(),
    bMin: numeric({ precision: 12, scale: 4 }).notNull(),
    bonusCap: numeric({ precision: 10, scale: 3 }).notNull(),
    penaltyCap: numeric({ precision: 10, scale: 3 }).notNull(),
    calcMode: varchar({ length: 12 }).$type<CalcMode>().notNull().default("LEGACY_5"),
    note: text(),
    approvalState: varchar({ length: 20 }).$type<ApprovalState>().notNull().default("DRAFT"),
    createdBy: uuid().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.policyCode, t.versionNo),
    check("kpi_policies_abc_ck", sql`${t.aMin} > ${t.bMin} AND ${t.bMin} >= 0`),
    check("kpi_policies_cap_ck", sql`${t.bonusCap} >= 0 AND ${t.penaltyCap} >= 0 AND ${t.pointFactor} > 0`),
    check("kpi_policies_state_ck", oneOf(t.approvalState, APPROVAL_STATES)),
    check("kpi_policies_mode_ck", oneOf(t.calcMode, CALC_MODES)),
    check(
      "kpi_policies_effective_ck",
      sql`${t.approvalState} <> 'APPROVED' OR (${t.effectiveFromMonth} IS NOT NULL AND ${t.approvedBy} IS NOT NULL)`,
    ),
  ],
);

/** Ngưỡng A/B/C riêng của một nhóm; không có thì dùng ngưỡng của chính sách KPI. */
export const gradePolicies = pgTable(
  "grade_policies",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    versionNo: integer().notNull(),
    effectiveFromMonth: month().notNull(),
    aMin: numeric({ precision: 12, scale: 4 }).notNull(),
    bMin: numeric({ precision: 12, scale: 4 }).notNull(),
    note: text(),
    approvalState: varchar({ length: 20 }).$type<ApprovalState>().notNull().default("PROPOSED"),
    createdBy: uuid().notNull().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.departmentId, t.versionNo),
    check("grade_policies_abc_ck", sql`${t.aMin} > ${t.bMin} AND ${t.bMin} >= 0`),
    check("grade_policies_state_ck", oneOf(t.approvalState, APPROVAL_STATES)),
    check("grade_policies_month_ck", monthOk(t.effectiveFromMonth)),
  ],
);

export const targetDefaults = pgTable(
  "target_defaults",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    /** NULL = mặc định toàn bộ phận; có giá trị = mặc định theo vị trí. */
    positionName: varchar({ length: 150 }),
    monthlyPoints: numeric({ precision: 14, scale: 4 }).notNull(),
    effectiveFromMonth: month().notNull(),
    approvalState: varchar({ length: 20 }).$type<ApprovalState>().notNull().default("PROPOSED"),
    note: text(),
    createdBy: uuid().notNull().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    check("target_defaults_points_ck", sql`${t.monthlyPoints} > 0`),
    check("target_defaults_state_ck", oneOf(t.approvalState, APPROVAL_STATES)),
  ],
);

export const employeeMonthTargets = pgTable(
  "employee_month_targets",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    performanceMonth: month().notNull(),
    versionNo: integer().notNull(),
    monthlyPoints: numeric({ precision: 14, scale: 4 }).notNull(),
    derivedFromDefaultId: uuid().references(() => targetDefaults.id),
    approvalState: varchar({ length: 20 }).$type<ApprovalState>().notNull().default("PROPOSED"),
    reason: text(),
    createdBy: uuid().notNull().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.employeeId, t.performanceMonth, t.versionNo),
    uniqueIndex("uq_effective_target").on(t.employeeId, t.performanceMonth).where(sql`${t.approvalState} = 'APPROVED'`),
    uniqueIndex("uq_pending_target").on(t.employeeId, t.performanceMonth).where(sql`${t.approvalState} = 'PROPOSED'`),
    check("targets_points_ck", sql`${t.monthlyPoints} > 0`),
    check("targets_month_ck", monthOk(t.performanceMonth)),
    check("targets_approver_ck", sql`${t.approvalState} <> 'APPROVED' OR ${t.approvedBy} IS NOT NULL`),
  ],
);

/** Các quyết định BLOCK-xx: giá trị chỉ có hiệu lực sau khi được phê duyệt. */
export const appSettings = pgTable("app_settings", {
  key: varchar({ length: 60 }).primaryKey(),
  value: jsonb().$type<string | number | boolean>(),
  pendingValue: jsonb().$type<string | number | boolean>(),
  proposedBy: uuid().references(() => users.id),
  approvedBy: uuid().references(() => users.id),
  approvedAt: ts(),
  updatedAt: createdAt(),
});

/* ---------- A3. Kế hoạch, công việc, nghiệm thu ---------- */
export const workPlans = pgTable(
  "work_plans",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    weekStart: date().notNull(),
    status: varchar({ length: 20 }).$type<"DRAFT" | "PUBLISHED">().notNull().default("DRAFT"),
    note: text(),
    createdBy: uuid().notNull().references(() => users.id),
    publishedAt: ts(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique().on(t.departmentId, t.weekStart),
    check("work_plans_monday_ck", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("work_plans_status_ck", sql`${t.status} IN ('DRAFT','PUBLISHED')`),
  ],
);

export const workTemplates = pgTable(
  "work_templates",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    jobId: uuid().notNull().references(() => jobs.id),
    title: varchar({ length: 400 }).notNull(),
    expectedOutput: text().notNull(),
    checklist: jsonb().$type<string[]>().notNull().default([]),
    unitQuantity: numeric({ precision: 12, scale: 4 }).notNull(),
    scaleFactor: numeric({ precision: 6, scale: 2 }).notNull(),
    scaleReason: text(),
    scopeKey: varchar({ length: 250 }),
    /** 1 = thứ Hai … 7 = Chủ nhật */
    startWeekday: smallint().notNull(),
    dueWeekday: smallint().notNull(),
    evidenceRequired: boolean().notNull().default(false),
    assigneeIds: jsonb().$type<string[]>().notNull(),
    /** Tỷ phần của việc chung; NULL = chia đều */
    shares: jsonb().$type<Record<string, string>>(),
    /** WEEKLY hằng tuần; BIWEEKLY 2 tuần/lần tính từ anchorWeek; MONTHLY tuần có thứ Hai đầu tiên của tháng */
    recurrence: varchar({ length: 10 }).$type<"WEEKLY" | "BIWEEKLY" | "MONTHLY">().notNull().default("WEEKLY"),
    anchorWeek: date(),
    isActive: boolean().notNull().default(true),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    check("work_templates_recurrence_ck", sql`${t.recurrence} IN ('WEEKLY','BIWEEKLY','MONTHLY') AND (${t.recurrence} <> 'BIWEEKLY' OR ${t.anchorWeek} IS NOT NULL)`),
    check(
      "work_templates_days_ck",
      sql`${t.startWeekday} BETWEEN 1 AND 7 AND ${t.dueWeekday} BETWEEN ${t.startWeekday} AND 7`,
    ),
  ],
);

export const workPackages = pgTable(
  "work_packages",
  {
    id: id(),
    workPlanId: uuid().references(() => workPlans.id),
    templateId: uuid().references(() => workTemplates.id),
    departmentId: uuid().notNull().references(() => departments.id),
    jobId: uuid().notNull().references(() => jobs.id),
    jobVersionId: uuid().notNull().references(() => jobVersions.id),
    policyId: uuid().references(() => kpiPolicies.id),
    title: varchar({ length: 400 }).notNull(),
    expectedOutput: text().notNull(),
    acceptanceChecklist: jsonb().$type<string[]>().notNull().default([]),
    managerNotes: text(),
    workWeekStart: date().notNull(),
    startAt: ts().notNull(),
    dueAt: ts().notNull(),
    performanceMonth: month().notNull(),
    unitQuantity: numeric({ precision: 12, scale: 4 }).notNull(),
    scaleFactor: numeric({ precision: 6, scale: 2 }).notNull(),
    scaleReason: text(),
    /* Snapshot tại thời điểm công bố: không join danh mục mới để tính điểm cũ. */
    complexitySnapshot: smallint().notNull(),
    pointFactorSnapshot: numeric({ precision: 8, scale: 4 }).notNull(),
    basePointsSnapshot: numeric({ precision: 12, scale: 4 }).notNull(),
    totalPointsSnapshot: points().notNull(),
    unitSnapshot: varchar({ length: 150 }).notNull(),
    calcMode: varchar({ length: 12 }).$type<CalcMode>().notNull().default("LEGACY_5"),
    criteriaSnapshot: jsonb().$type<Criterion[]>().notNull().default([]),
    autoAcceptSnapshot: boolean().notNull().default(false),
    scopeKey: varchar({ length: 250 }),
    duplicateReason: text(),
    priority: varchar({ length: 12, enum: PRIORITIES }).notNull().default("NORMAL"),
    evidenceRequired: boolean().notNull().default(false),
    /** Việc đột xuất ngoài kế hoạch tuần phải có lý do. */
    adHocReason: text(),
    /** Ghi nhận bổ sung việc đã làm (tạo khi hạn đã qua): không tính quá hạn hay nộp sau hạn */
    backfillReason: text(),
    publishState: varchar({ length: 12 }).$type<"DRAFT" | "PUBLISHED">().notNull().default("DRAFT"),
    publishedAt: ts(),
    status: varchar({ length: 30 }).$type<TaskStatus>().notNull().default("CHUA_THUC_HIEN"),
    cancellationKind: varchar({ length: 20 }).$type<CancelKind>(),
    cancellationReason: text(),
    cancelledBy: uuid().references(() => users.id),
    createdBy: uuid().notNull().references(() => users.id),
    rowVersion: integer().notNull().default(1),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index().on(t.departmentId, t.performanceMonth, t.status),
    index().on(t.workWeekStart, t.departmentId),
    uniqueIndex("uq_template_week").on(t.templateId, t.workWeekStart).where(sql`${t.status} <> 'DA_HUY'`),
    check("packages_status_ck", oneOf(t.status, TASK_STATUSES)),
    check("packages_publish_ck", sql`${t.publishState} IN ('DRAFT','PUBLISHED')`),
    check("packages_dates_ck", sql`${t.dueAt} >= ${t.startAt}`),
    check("packages_month_ck", monthOk(t.performanceMonth)),
    check("packages_qty_ck", sql`${t.unitQuantity} > 0 AND ${t.scaleFactor} > 0`),
    check(
      "packages_cancel_ck",
      sql`${t.status} <> 'DA_HUY' OR (${t.cancellationKind} IS NOT NULL AND ${t.cancellationReason} IS NOT NULL)`,
    ),
    check("packages_cancel_kind_ck", oneOf(t.cancellationKind, CANCEL_KINDS)),
    check("packages_mode_ck", sql`${t.calcMode} = 'LEGACY_5' OR (${t.calcMode} = 'KPI7' AND ${t.unitQuantity} = 1)`),
    check("packages_origin_ck", sql`${t.workPlanId} IS NOT NULL OR ${t.adHocReason} IS NOT NULL`),
  ],
);

export const taskAssignments = pgTable(
  "task_assignments",
  {
    id: id(),
    workPackageId: uuid().notNull().references(() => workPackages.id),
    employeeId: uuid().notNull().references(() => employees.id),
    allocationShare: numeric({ precision: 14, scale: 12 }).notNull(),
    assignedPointsSnapshot: points().notNull(),
    /** Đầu mối chịu trách nhiệm chính của việc nhiều người */
    isLead: boolean().notNull().default(false),
    progressStatus: varchar({ length: 30 }).$type<TaskStatus>().notNull().default("CHUA_THUC_HIEN"),
    progressPercent: smallint().notNull().default(0),
    acknowledgedAt: ts(),
    submittedAt: ts(),
    pauseReviewDate: date(),
    currentReviewId: uuid().references((): AnyPgColumn => taskReviews.id),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique().on(t.workPackageId, t.employeeId),
    index().on(t.employeeId, t.progressStatus),
    check("assignments_share_ck", sql`${t.allocationShare} > 0 AND ${t.allocationShare} <= 1`),
    check("assignments_points_ck", sql`${t.assignedPointsSnapshot} >= 0`),
    check("assignments_percent_ck", sql`${t.progressPercent} BETWEEN 0 AND 100`),
    check("assignments_status_ck", oneOf(t.progressStatus, TASK_STATUSES)),
    check("assignments_review_ck", sql`${t.progressStatus} <> 'DA_NGHIEM_THU' OR ${t.currentReviewId} IS NOT NULL`),
  ],
);

export type ProgressKind = "STATUS" | "PROGRESS" | "COMMENT" | "DEADLINE" | "SUBMIT" | "REVIEW" | "REOPEN" | "DECISION";

/** Nhật ký tiến độ / nhận xét / đổi hạn: chỉ thêm. */
export const taskProgress = pgTable(
  "task_progress",
  {
    id: id(),
    assignmentId: uuid().references(() => taskAssignments.id),
    workPackageId: uuid().notNull().references(() => workPackages.id),
    /** NULL = tác vụ tự động của hệ thống */
    actorId: uuid().references(() => users.id),
    kind: varchar({ length: 20 }).$type<ProgressKind>().notNull(),
    oldStatus: varchar({ length: 30 }).$type<TaskStatus>(),
    newStatus: varchar({ length: 30 }).$type<TaskStatus>(),
    percent: smallint(),
    note: text(),
    meta: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workPackageId, t.createdAt)],
);

/** Phiên bản kết quả đã nộp: bất biến sau khi tạo. */
export const taskSubmissions = pgTable(
  "task_submissions",
  {
    id: id(),
    assignmentId: uuid().notNull().references(() => taskAssignments.id),
    versionNo: integer().notNull(),
    completionNote: text().notNull(),
    evidenceIds: jsonb().$type<string[]>().notNull().default([]),
    submittedBy: uuid().notNull().references(() => users.id),
    submittedAt: createdAt(),
  },
  (t) => [unique().on(t.assignmentId, t.versionNo)],
);

export const evidenceFiles = pgTable(
  "evidence_files",
  {
    id: id(),
    assignmentId: uuid().notNull().references(() => taskAssignments.id),
    objectKey: text().notNull().unique(),
    originalName: varchar({ length: 350 }).notNull(),
    mediaType: varchar({ length: 140 }).notNull(),
    byteSize: bigint({ mode: "number" }).notNull(),
    sha256: char({ length: 64 }),
    status: varchar({ length: 12 }).$type<"PENDING" | "READY">().notNull().default("PENDING"),
    uploadedBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.assignmentId), check("evidence_size_ck", sql`${t.byteSize} > 0`)],
);

/** AUTO_NO_EXCEPTION: tự nghiệm thu việc đã nộp; AUTO_DAILY: tự hoàn thành việc nhóm đặc thù không nộp trong ngày */
export type ReviewMode = "MANUAL" | "AUTO_NO_EXCEPTION" | "AUTO_DAILY";
export const taskReviews = pgTable(
  "task_reviews",
  {
    id: id(),
    assignmentId: uuid().notNull().references(() => taskAssignments.id),
    submissionId: uuid().references(() => taskSubmissions.id),
    reviewVersion: integer().notNull(),
    outcome: varchar({ length: 20 }).$type<"ACCEPT" | "RETURN_FOR_REVISION">().notNull(),
    acceptanceRate: numeric({ precision: 5, scale: 4 }),
    awardedPointsSnapshot: points().notNull().default("0"),
    comment: text(),
    mode: varchar({ length: 20 }).$type<ReviewMode>().notNull().default("MANUAL"),
    criteriaResults: jsonb().$type<(Criterion & { passed: boolean })[]>(),
    /** NULL chỉ khi hệ thống tự nghiệm thu, không ghi nhận ngoại lệ */
    reviewedBy: uuid().references(() => users.id),
    reviewedAt: createdAt(),
    supersedesReviewId: uuid().references((): AnyPgColumn => taskReviews.id),
    appealId: uuid().references((): AnyPgColumn => appeals.id),
  },
  (t) => [
    unique().on(t.assignmentId, t.reviewVersion),
    check("reviews_rate_ck", sql`${t.acceptanceRate} IS NULL OR ${t.acceptanceRate} BETWEEN 0 AND 1`),
    check("reviews_points_ck", sql`${t.awardedPointsSnapshot} >= 0`),
    check("reviews_mode_ck", sql`(${t.mode} = 'MANUAL' AND ${t.reviewedBy} IS NOT NULL) OR (${t.mode} IN ('AUTO_NO_EXCEPTION','AUTO_DAILY') AND ${t.reviewedBy} IS NULL)`),
    check(
      "reviews_outcome_ck",
      sql`(${t.outcome} = 'ACCEPT' AND ${t.acceptanceRate} IS NOT NULL) OR (${t.outcome} = 'RETURN_FOR_REVISION' AND ${t.acceptanceRate} IS NULL)`,
    ),
  ],
);

/* ---------- A4. Khiếu nại, ngoại lệ, điều chỉnh, báo cáo ---------- */
export const appeals = pgTable(
  "appeals",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    employeeId: uuid().notNull().references(() => employees.id),
    assignmentId: uuid().references((): AnyPgColumn => taskAssignments.id),
    reviewId: uuid().references((): AnyPgColumn => taskReviews.id),
    monthlyScoreId: uuid().references((): AnyPgColumn => monthlyEmployeeScores.id),
    performanceMonth: month().notNull(),
    reason: text().notNull(),
    status: varchar({ length: 20 }).$type<AppealStatus>().notNull().default("OPEN"),
    responseText: text(),
    respondedBy: uuid().references(() => users.id),
    respondedAt: ts(),
    escalationReason: text(),
    decisionText: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: ts(),
    dueAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.employeeId, t.performanceMonth, t.status),
    uniqueIndex("uq_open_task_appeal").on(t.assignmentId).where(sql`${t.status} IN ('OPEN','RESPONDED','ESCALATED')`),
    uniqueIndex("uq_open_score_appeal").on(t.monthlyScoreId).where(sql`${t.status} IN ('OPEN','RESPONDED','ESCALATED')`),
    check("appeals_target_ck", sql`num_nonnulls(${t.assignmentId}, ${t.monthlyScoreId}) = 1`),
    check("appeals_status_ck", oneOf(t.status, APPEAL_STATUSES)),
  ],
);

export type ExceptionResolution = "KEEP_TARGET" | "ADJUST_TARGET" | "CONFIRM_CANCEL" | "REOPEN_TASK" | "NOT_EVALUATED";

export const kpiExceptions = pgTable(
  "exceptions",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    performanceMonth: month().notNull(),
    workPackageId: uuid().references(() => workPackages.id),
    exceptionType: varchar({ length: 40 }).$type<ExceptionType>().notNull(),
    reason: text().notNull(),
    proposedResolution: text(),
    status: varchar({ length: 12 }).$type<"OPEN" | "APPROVED" | "REJECTED">().notNull().default("OPEN"),
    resolution: varchar({ length: 20 }).$type<ExceptionResolution>(),
    decisionText: text(),
    oldTarget: numeric({ precision: 14, scale: 4 }),
    newTarget: numeric({ precision: 14, scale: 4 }),
    /** Điểm giao G tại lúc quyết định; nếu G giảm thêm thì phải xét lại. */
    assignedPointsAtDecision: points(),
    requestedBy: uuid().notNull().references(() => users.id),
    decidedBy: uuid().references(() => users.id),
    decidedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.employeeId, t.performanceMonth, t.status),
    check("exceptions_type_ck", oneOf(t.exceptionType, EXCEPTION_TYPES)),
    check("exceptions_status_ck", sql`${t.status} IN ('OPEN','APPROVED','REJECTED')`),
    check(
      "exceptions_decided_ck",
      sql`${t.status} = 'OPEN' OR (${t.decidedBy} IS NOT NULL AND ${t.decisionText} IS NOT NULL)`,
    ),
  ],
);

export const scoreAdjustments = pgTable(
  "score_adjustments",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    performanceMonth: month().notNull(),
    adjustmentKind: varchar({ length: 10 }).$type<"BONUS" | "PENALTY">().notNull(),
    amount: numeric({ precision: 10, scale: 3 }).notNull(),
    reason: text().notNull(),
    sourceRef: text().notNull(),
    sourceAssignmentId: uuid().references(() => taskAssignments.id),
    status: varchar({ length: 12 }).$type<"PROPOSED" | "APPROVED" | "REJECTED">().notNull().default("PROPOSED"),
    decisionNote: text(),
    proposedBy: uuid().notNull().references(() => users.id),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.employeeId, t.performanceMonth, t.status),
    check("adjustments_kind_ck", sql`${t.adjustmentKind} IN ('BONUS','PENALTY')`),
    check("adjustments_amount_ck", sql`${t.amount} > 0`),
    check("adjustments_status_ck", sql`${t.status} IN ('PROPOSED','APPROVED','REJECTED')`),
  ],
);

export const monthlyReports = pgTable(
  "monthly_report_versions",
  {
    id: id(),
    reportCode: varchar({ length: 50 }).notNull().unique(),
    departmentId: uuid().notNull().references(() => departments.id),
    performanceMonth: month().notNull(),
    reportVersion: integer().notNull(),
    status: varchar({ length: 20 }).$type<ReportStatus>().notNull().default("DRAFT"),
    policyId: uuid().references(() => kpiPolicies.id),
    managerNote: text(),
    employeeNotes: jsonb().$type<Record<string, string>>().notNull().default({}),
    createdBy: uuid().notNull().references(() => users.id),
    submittedBy: uuid().references(() => users.id),
    submittedAt: ts(),
    returnedBy: uuid().references(() => users.id),
    returnedAt: ts(),
    returnReason: text(),
    approvedBy: uuid().references(() => users.id),
    approvedAt: ts(),
    approvalNote: text(),
    lockedAt: ts(),
    replacesReportId: uuid().references((): AnyPgColumn => monthlyReports.id),
    revisionReason: text(),
    reportPayload: jsonb().$type<unknown>(),
    reportSha256: char({ length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.departmentId, t.performanceMonth, t.reportVersion),
    uniqueIndex("uq_locked_report").on(t.departmentId, t.performanceMonth).where(sql`${t.status} = 'LOCKED'`),
    uniqueIndex("uq_working_report")
      .on(t.departmentId, t.performanceMonth)
      .where(sql`${t.status} IN ('DRAFT','SUBMITTED','RETURNED')`),
    check("reports_status_ck", oneOf(t.status, REPORT_STATUSES)),
    check("reports_month_ck", monthOk(t.performanceMonth)),
    check(
      "reports_locked_ck",
      sql`${t.status} NOT IN ('LOCKED','SUPERSEDED') OR (${t.approvedBy} IS NOT NULL AND ${t.reportPayload} IS NOT NULL AND ${t.reportSha256} IS NOT NULL AND ${t.policyId} IS NOT NULL)`,
    ),
  ],
);

export const monthlyEmployeeScores = pgTable(
  "monthly_employee_scores",
  {
    id: id(),
    reportVersionId: uuid().notNull().references(() => monthlyReports.id),
    employeeId: uuid().notNull().references(() => employees.id),
    targetSnapshot: numeric({ precision: 14, scale: 4 }),
    assignedPoints: points().notNull(),
    awardedPoints: points().notNull(),
    bonusPoints: numeric({ precision: 12, scale: 4 }).notNull(),
    penaltyPoints: numeric({ precision: 12, scale: 4 }).notNull(),
    finalKpi: numeric({ precision: 30, scale: 12 }),
    grade: char({ length: 1 }).$type<"A" | "B" | "C">(),
    evaluationStatus: varchar({ length: 32 }).$type<EvaluationStatus>().notNull().default("EVALUATED"),
    policyThresholdsSnapshot: jsonb().notNull(),
    detailsSnapshot: jsonb().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.reportVersionId, t.employeeId),
    index().on(t.employeeId),
    check("scores_target_ck", sql`${t.targetSnapshot} > 0 AND ${t.finalKpi} >= 0`),
    check("scores_grade_ck", sql`${t.grade} IN ('A','B','C')`),
    check("scores_evaluation_ck", oneOf(t.evaluationStatus, EVALUATION_STATUSES)),
    check(
      "scores_complete_ck",
      sql`(${t.evaluationStatus} = 'EVALUATED' AND num_nulls(${t.targetSnapshot}, ${t.finalKpi}, ${t.grade}) = 0) OR (${t.evaluationStatus} <> 'EVALUATED' AND num_nonnulls(${t.finalKpi}, ${t.grade}) = 0)`,
    ),
  ],
);

export const reportExports = pgTable("report_exports", {
  id: id(),
  reportVersionId: uuid().notNull().references(() => monthlyReports.id),
  exportFormat: varchar({ length: 8 }).notNull(),
  storageKey: text().notNull(),
  sha256: char({ length: 64 }).notNull(),
  exportedBy: uuid().notNull().references(() => users.id),
  exportedAt: createdAt(),
});

/* ---------- Vận hành ---------- */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: id(),
    actorId: uuid().references(() => users.id),
    actorLabel: varchar({ length: 200 }),
    entityType: varchar({ length: 60 }).notNull(),
    entityId: uuid(),
    departmentId: uuid().references(() => departments.id),
    action: varchar({ length: 60 }).notNull(),
    oldData: jsonb(),
    newData: jsonb(),
    reason: text(),
    requestId: varchar({ length: 60 }),
    ip: varchar({ length: 64 }),
    userAgent: varchar({ length: 300 }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.entityType, t.entityId, t.createdAt),
    index().on(t.createdAt),
    index().on(t.departmentId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid().notNull().references(() => users.id),
    type: varchar({ length: 60 }).notNull(),
    title: varchar({ length: 300 }).notNull(),
    body: text(),
    targetUrl: text(),
    dedupeKey: varchar({ length: 200 }),
    priority: varchar({ length: 10 }).$type<"NORMAL" | "IMPORTANT" | "URGENT">().notNull().default("NORMAL"),
    requiresConfirm: boolean().notNull().default(false),
    readAt: ts(),
    /** Người nhận xác nhận đã nắm thông tin; khác với đã đọc và không có nghĩa sự cố đã xử lý xong. */
    confirmedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.readAt, t.createdAt), unique().on(t.userId, t.dedupeKey)],
);

export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    actorId: uuid().notNull().references(() => users.id),
    idempotencyKey: varchar({ length: 180 }).notNull(),
    requestHash: char({ length: 64 }).notNull(),
    responseStatus: integer(),
    responseBody: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.actorId, t.idempotencyKey] })],
);

/* ---------- Nâng cấp 7 nhóm: điểm, điều phối ---------- */
/** Sổ điểm: mỗi lần nghiệm thu/hiệu chỉnh/mở lại ghi một dòng chênh lệch; tổng = điểm đang hiệu lực. */
export const taskScoreLedger = pgTable(
  "task_score_ledger",
  {
    id: id(),
    assignmentId: uuid().notNull().references(() => taskAssignments.id),
    employeeId: uuid().notNull().references(() => employees.id),
    performanceMonth: month().notNull(),
    entryKind: varchar({ length: 12 }).$type<"ACCEPT" | "CORRECT" | "REVERSE" | "BACKFILL">().notNull(),
    reviewId: uuid().notNull().references(() => taskReviews.id),
    delta: points().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("uq_ledger_source").on(t.reviewId, t.entryKind),
    index().on(t.employeeId, t.performanceMonth),
    index().on(t.assignmentId),
    check("ledger_month_ck", monthOk(t.performanceMonth)),
  ],
);

export const taskProposals = pgTable(
  "task_proposals",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    departmentId: uuid().notNull().references(() => departments.id),
    weekStart: date().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: varchar({ length: 12 }).$type<"SUBMITTED" | "APPROVED" | "REJECTED" | "WITHDRAWN">().notNull().default("SUBMITTED"),
    decisionNote: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: ts(),
    workPackageId: uuid().unique().references(() => workPackages.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.departmentId, t.weekStart, t.status),
    check("proposals_status_ck", sql`${t.status} IN ('SUBMITTED','APPROVED','REJECTED','WITHDRAWN')`),
  ],
);

export type DecisionType = "PRIORITY" | "DEADLINE" | "REASSIGN";
/** Quyết định điều phối sau khi giao: lưu giá trị trước và sau, không kết luận lỗi thuộc về ai. */
export const taskDecisions = pgTable(
  "task_decisions",
  {
    id: id(),
    /** Các việc cùng bị tác động bởi một lần điều phối có chung mã */
    batchId: uuid().notNull(),
    workPackageId: uuid().notNull().references(() => workPackages.id),
    decisionType: varchar({ length: 12 }).$type<DecisionType>().notNull(),
    oldData: jsonb().notNull(),
    newData: jsonb().notNull(),
    reason: text().notNull(),
    urgentTaskId: uuid().references(() => workPackages.id),
    overloadId: uuid().references((): AnyPgColumn => overloadRequests.id),
    decidedBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workPackageId, t.createdAt)],
);

export const overloadRequests = pgTable(
  "overload_requests",
  {
    id: id(),
    employeeId: uuid().notNull().references(() => employees.id),
    weekStart: date().notNull(),
    reason: text().notNull(),
    status: varchar({ length: 10 }).$type<"OPEN" | "RESOLVED" | "DECLINED">().notNull().default("OPEN"),
    decisionNote: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("uq_open_overload").on(t.employeeId, t.weekStart).where(sql`${t.status} = 'OPEN'`),
    check("overload_status_ck", sql`${t.status} IN ('OPEN','RESOLVED','DECLINED')`),
  ],
);

/* ---------- Kiểm tra chất lượng ---------- */
export const qualityInspections = pgTable(
  "quality_inspections",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    area: varchar({ length: 250 }).notNull(),
    checklist: jsonb().$type<string[]>().notNull().default([]),
    results: jsonb().$type<{ text: string; passed: boolean; note: string | null }[]>(),
    /** Người được ủy quyền kiểm tra; không có quyền sửa điểm */
    inspectorId: uuid().notNull().references(() => employees.id),
    plannedDate: date().notNull(),
    status: varchar({ length: 10 }).$type<"PLANNED" | "DONE" | "CANCELLED">().notNull().default("PLANNED"),
    note: text(),
    completedAt: ts(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.departmentId, t.plannedDate), index().on(t.inspectorId, t.status)],
);

export const qualityFindings = pgTable(
  "quality_findings",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    inspectionId: uuid().references(() => qualityInspections.id),
    workPackageId: uuid().references(() => workPackages.id),
    responsibleId: uuid().references(() => employees.id),
    description: text().notNull(),
    severity: varchar({ length: 10 }).$type<"MINOR" | "MAJOR" | "CRITICAL">().notNull(),
    dueDate: date(),
    status: varchar({ length: 12 }).$type<"OPEN" | "REMEDIATED" | "CLOSED" | "DISMISSED">().notNull().default("OPEN"),
    remediation: text(),
    rootCause: text(),
    closingNote: text(),
    reportedBy: uuid().notNull().references(() => users.id),
    closedBy: uuid().references(() => users.id),
    closedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.departmentId, t.status),
    index().on(t.workPackageId),
    check("findings_status_ck", sql`${t.status} IN ('OPEN','REMEDIATED','CLOSED','DISMISSED')`),
  ],
);

/* ---------- Lịch ca và bàn giao ---------- */
export const shifts = pgTable(
  "shifts",
  {
    id: id(),
    departmentId: uuid().notNull().references(() => departments.id),
    employeeId: uuid().notNull().references(() => employees.id),
    name: varchar({ length: 100 }).notNull(),
    site: varchar({ length: 200 }).notNull(),
    startAt: ts().notNull(),
    endAt: ts().notNull(),
    checklist: jsonb().$type<string[]>().notNull().default([]),
    status: varchar({ length: 10 }).$type<"PLANNED" | "CANCELLED">().notNull().default("PLANNED"),
    rowVersion: integer().notNull().default(1),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.departmentId, t.startAt),
    index().on(t.employeeId, t.startAt),
    check("shifts_dates_ck", sql`${t.endAt} > ${t.startAt} AND ${t.endAt} <= ${t.startAt} + interval '24 hours'`),
    check("shifts_status_ck", sql`${t.status} IN ('PLANNED','CANCELLED')`),
  ],
);

/** Đổi người/giờ/hủy ca: giữ lại phân công cũ, chỉ thêm. */
export const shiftChanges = pgTable("shift_changes", {
  id: id(),
  shiftId: uuid().notNull().references(() => shifts.id),
  oldData: jsonb().notNull(),
  newData: jsonb().notNull(),
  reason: text().notNull(),
  changedBy: uuid().notNull().references(() => users.id),
  createdAt: createdAt(),
});

export const shiftHandovers = pgTable(
  "shift_handovers",
  {
    id: id(),
    fromShiftId: uuid().notNull().unique().references(() => shifts.id),
    toShiftId: uuid().notNull().unique().references(() => shifts.id),
    checklist: jsonb().$type<{ text: string; ok: boolean; note: string | null }[]>().notNull(),
    exceptions: text(),
    outgoingBy: uuid().notNull().references(() => employees.id),
    outgoingAt: createdAt(),
    incomingBy: uuid().references(() => employees.id),
    incomingAt: ts(),
    incomingNote: text(),
    /** Người nhận không đồng ý hiện trạng: chuyển trưởng phòng xử lý */
    disputed: boolean().notNull().default(false),
    resolvedBy: uuid().references(() => users.id),
    resolvedAt: ts(),
    resolution: text(),
  },
  (t) => [
    check("handover_people_ck", sql`${t.incomingBy} IS NULL OR ${t.incomingBy} <> ${t.outgoingBy}`),
    check("handover_confirm_ck", sql`(${t.incomingBy} IS NULL) = (${t.incomingAt} IS NULL)`),
    check("handover_shift_ck", sql`${t.fromShiftId} <> ${t.toShiftId}`),
  ],
);

export const shiftLogs = pgTable(
  "shift_logs",
  {
    id: id(),
    shiftId: uuid().notNull().references(() => shifts.id),
    kind: varchar({ length: 10 }).$type<"NOTE" | "INCIDENT">().notNull(),
    severity: varchar({ length: 10 }).$type<"MINOR" | "MAJOR" | "CRITICAL">(),
    content: text().notNull(),
    resolvedAt: ts(),
    resolvedBy: uuid().references(() => users.id),
    resolution: text(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.shiftId), check("shift_logs_kind_ck", sql`${t.kind} IN ('NOTE','INCIDENT') AND (${t.kind} = 'NOTE' OR ${t.severity} IS NOT NULL)`)],
);

/* ---------- Xe ---------- */
export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    plate: varchar({ length: 20 }).notNull().unique(),
    name: varchar({ length: 150 }).notNull(),
    seats: smallint().notNull(),
    odometer: integer().notNull().default(0),
    inspectionUntil: date(),
    insuranceUntil: date(),
    nextServiceDate: date(),
    nextServiceOdo: integer(),
    /** Khác NULL = tạm ngừng sử dụng, không được xuất xe */
    blockedReason: text(),
    blockedAt: ts(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("vehicles_numbers_ck", sql`${t.seats} > 0 AND ${t.odometer} >= 0`)],
);

export const vehicleBookings = pgTable(
  "vehicle_bookings",
  {
    id: id(),
    vehicleId: uuid().notNull().references(() => vehicles.id),
    driverId: uuid().references(() => employees.id),
    requestedBy: uuid().notNull().references(() => users.id),
    tripKind: varchar({ length: 10 }).$type<"NORMAL" | "SPECIAL">().notNull().default("NORMAL"),
    purpose: varchar({ length: 400 }).notNull(),
    destination: varchar({ length: 300 }).notNull(),
    passengers: smallint(),
    startAt: ts().notNull(),
    endAt: ts().notNull(),
    status: varchar({ length: 12 }).$type<BookingStatus>().notNull().default("REQUESTED"),
    bufferReason: text(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: ts(),
    decisionNote: text(),
    departedAt: ts(),
    returnedAt: ts(),
    odoStart: integer(),
    odoEnd: integer(),
    costs: jsonb().$type<{ label: string; amount: string }[]>().notNull().default([]),
    journeyNote: text(),
    /** Việc KPI đã gom chuyến này; mỗi chuyến chỉ thuộc tối đa một việc */
    workPackageId: uuid().references(() => workPackages.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.vehicleId, t.startAt),
    index().on(t.driverId, t.startAt),
    check("bookings_dates_ck", sql`${t.endAt} > ${t.startAt}`),
    check("bookings_status_ck", oneOf(t.status, BOOKING_STATUSES)),
    check("bookings_kind_ck", sql`${t.tripKind} IN ('NORMAL','SPECIAL')`),
    check("bookings_driver_ck", sql`${t.status} NOT IN ('APPROVED','DISPATCHED','RETURNED') OR ${t.driverId} IS NOT NULL`),
    check("bookings_odo_ck", sql`${t.odoEnd} IS NULL OR ${t.odoEnd} >= ${t.odoStart}`),
  ],
);

export const vehicleChecks = pgTable(
  "vehicle_checks",
  {
    id: id(),
    vehicleId: uuid().notNull().references(() => vehicles.id),
    bookingId: uuid().references(() => vehicleBookings.id),
    items: jsonb().$type<{ text: string; ok: boolean; critical: boolean; note: string | null }[]>().notNull(),
    passed: boolean().notNull(),
    note: text(),
    checkedBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.vehicleId, t.createdAt)],
);

export const vehicleIncidents = pgTable(
  "vehicle_incidents",
  {
    id: id(),
    vehicleId: uuid().notNull().references(() => vehicles.id),
    bookingId: uuid().references(() => vehicleBookings.id),
    severity: varchar({ length: 10 }).$type<"MINOR" | "MAJOR" | "CRITICAL">().notNull(),
    description: text().notNull(),
    resolvedAt: ts(),
    resolvedBy: uuid().references(() => users.id),
    resolution: text(),
    reportedBy: uuid().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.vehicleId, t.resolvedAt)],
);

export const vehicleServices = pgTable("vehicle_services", {
  id: id(),
  vehicleId: uuid().notNull().references(() => vehicles.id),
  kind: varchar({ length: 12 }).$type<"MAINTENANCE" | "INSPECTION" | "INSURANCE" | "REPAIR">().notNull(),
  doneDate: date().notNull(),
  odometer: integer(),
  cost: numeric({ precision: 14, scale: 0 }),
  note: text(),
  createdBy: uuid().notNull().references(() => users.id),
  createdAt: createdAt(),
});

/* ---------- Kế toán, nhập dữ liệu, tác vụ định kỳ ---------- */
/** Mỗi Kế toán xác nhận riêng từng phiên bản báo cáo đã phát hành. */
export const reportDeliveries = pgTable(
  "report_deliveries",
  {
    id: id(),
    reportVersionId: uuid().notNull().references(() => monthlyReports.id),
    accountantId: uuid().notNull().references(() => users.id),
    acknowledgedAt: createdAt(),
    processingStatus: varchar({ length: 14 }).$type<DeliveryStatus>().notNull().default("NOT_PROCESSED"),
    note: text(),
    updatedAt: createdAt(),
  },
  (t) => [unique().on(t.reportVersionId, t.accountantId), check("deliveries_status_ck", oneOf(t.processingStatus, DELIVERY_STATUSES))],
);

export const importBatches = pgTable("import_batches", {
  id: id(),
  kind: varchar({ length: 20 }).$type<"CATALOG" | "EMPLOYEE">().notNull(),
  fileSha256: char({ length: 64 }).notNull(),
  summary: jsonb().notNull(),
  importedBy: uuid().references(() => users.id),
  createdAt: createdAt(),
});

export const jobRuns = pgTable("job_runs", {
  id: id(),
  jobName: varchar({ length: 40 }).notNull(),
  result: jsonb().notNull(),
  createdAt: createdAt(),
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
/** Tệp lưu trong CSDL khi máy chủ không có ổ đĩa lâu dài (FILE_STORAGE=db). */
export const storedFiles = pgTable("stored_files", {
  key: text().primaryKey(),
  data: bytea().notNull(),
  byteSize: integer().notNull(),
  createdAt: createdAt(),
});
