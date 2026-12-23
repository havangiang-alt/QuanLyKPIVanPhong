import { and, asc, eq, ilike, inArray, isNull, gte, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Conn, getDb } from "@/db";
import {
  departments,
  employees,
  groupMemberships,
  importBatches,
  monthlyEmployeeScores,
  monthlyReports,
  passwordTokens,
  positions,
  taskAssignments,
  userDepartmentScopes,
  userRoles,
  users,
  workPackages,
} from "@/db/schema";
import { EMPLOYMENT_STATUSES, type Role, ROLES } from "@/domain/constants";
import { addDays, vnDate } from "@/domain/time";
import { parseCsv } from "@/lib/csv";
import { conflict, invalid, notFound, scopeDenied } from "@/lib/errors";
import { zDate, zOptText, zText } from "../api";
import { audit } from "../audit";
import { canReadDept, isAdmin, readableDeptIds } from "../authz";
import { type Ctx, issuePasswordToken, revokeSessions, sha256 } from "../session";

/* ---------- Bộ phận ---------- */
export const zDepartment = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,12}$/, "Mã gồm 2–12 chữ hoa/số"),
  name: zText(2, 120),
  positions: z.array(zText(2, 150)).default([]),
});
export const zDepartmentPatch = z.object({
  name: zText(2, 120).optional(),
  isActive: z.boolean().optional(),
  planningMode: z.enum(["PROPOSAL", "RECURRING"]).optional(),
  positions: z.array(zText(2, 150)).optional(),
  /** Tự hoàn thành 100% cuối ngày khi nhân viên không nộp; trưởng phòng kiểm tra ngẫu nhiên */
  autoCompleteDaily: z.boolean().optional(),
});

export async function listDepartments() {
  const db = getDb();
  const [ds, ps] = await Promise.all([
    db.select().from(departments).orderBy(departments.sortOrder, departments.code),
    db.select().from(positions).where(eq(positions.isActive, true)).orderBy(positions.name),
  ]);
  return ds.map((d) => ({ ...d, positions: ps.filter((p) => p.departmentId === d.id).map((p) => p.name) }));
}

async function syncPositions(conn: Conn, departmentId: string, names: string[]) {
  for (const name of new Set(names))
    await conn.insert(positions).values({ departmentId, name }).onConflictDoUpdate({ target: [positions.departmentId, positions.name], set: { isActive: true } });
  await conn
    .update(positions)
    .set({ isActive: false })
    .where(and(eq(positions.departmentId, departmentId), names.length ? notInArray(positions.name, names) : undefined));
}

export async function createDepartment(ctx: Ctx, input: z.output<typeof zDepartment>) {
  return getDb().transaction(async (tx) => {
    const [d] = await tx
      .insert(departments)
      .values({ code: input.code, name: input.name, sortOrder: sql`(SELECT coalesce(max(sort_order),0)+1 FROM departments)` })
      .returning();
    await syncPositions(tx, d!.id, input.positions);
    await audit(tx, ctx, { entity: "department", entityId: d!.id, departmentId: d!.id, action: "CREATE", new: input });
    return d;
  });
}

export async function updateDepartment(ctx: Ctx, id: string, input: z.output<typeof zDepartmentPatch>) {
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(departments).where(eq(departments.id, id)).for("update");
    if (!old) throw notFound("Bộ phận");
    if (input.isActive === false) {
      const n = await tx.$count(employees, and(eq(employees.departmentId, id), ne(employees.employmentStatus, "INACTIVE")));
      if (n) throw conflict("DEPARTMENT_IN_USE", `Bộ phận còn ${n} nhân sự đang làm việc, chưa thể ngừng sử dụng.`);
    }
    const { positions: names, autoCompleteDaily, ...rest } = input;
    // Bật lại khi đang bật thì giữ mốc cũ; chỉ việc có hạn từ mốc này mới được tự hoàn thành
    const since = autoCompleteDaily === undefined ? undefined : autoCompleteDaily ? (old.autoCompleteSince ?? new Date()) : null;
    const set = { ...rest, ...(since !== undefined ? { autoCompleteSince: since } : {}) };
    if (Object.keys(set).length) await tx.update(departments).set(set).where(eq(departments.id, id));
    if (names) await syncPositions(tx, id, names);
    await audit(tx, ctx, { entity: "department", entityId: id, departmentId: id, action: "UPDATE", old: { name: old.name, isActive: old.isActive, autoCompleteSince: old.autoCompleteSince }, new: { ...input, ...(since !== undefined ? { autoCompleteSince: since } : {}) } });
  });
}

/* ---------- Nhân sự ---------- */
const zPhone = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => !v || /^[0-9+().\s-]{8,20}$/.test(v), "Số điện thoại không hợp lệ");
const zEmail = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null)
  .refine((v) => !v || z.email().safeParse(v).success, "Email không hợp lệ");
const zBirth = z
  .union([z.literal(""), zDate, z.null()])
  .optional()
  .transform((v) => v || null)
  .refine((v) => !v || (v > "1930-01-01" && v < vnDate()), "Ngày sinh không hợp lệ");

export const zEmployee = z.object({
  employeeCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,30}$/, "Mã nhân viên không hợp lệ"),
  fullName: zText(2, 200),
  birthDate: zBirth,
  phone: zPhone,
  email: zEmail,
  jobTitle: zText(2, 150),
  departmentId: z.guid(),
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).default("ACTIVE"),
});
export const zEmployeePatch = zEmployee.omit({ employeeCode: true }).partial();
export const zEmployeeQuery = z.object({ departmentId: z.guid().optional(), status: z.enum(EMPLOYMENT_STATUSES).optional(), q: z.string().max(100).optional() });

export async function listEmployees(ctx: Ctx, q: z.output<typeof zEmployeeQuery>) {
  const u = ctx.user;
  // Quản trị quản lý hồ sơ nhân sự (không kèm điểm KPI)
  const scope = isAdmin(u) ? null : readableDeptIds(u);
  if (scope && q.departmentId && !canReadDept(u, q.departmentId)) throw scopeDenied();
  const where: (SQL | undefined)[] = [
    q.departmentId ? eq(employees.departmentId, q.departmentId) : undefined,
    q.status ? eq(employees.employmentStatus, q.status) : undefined,
    q.q ? or(ilike(employees.fullName, `%${q.q}%`), ilike(employees.employeeCode, `%${q.q}%`)) : undefined,
    // Nhân viên thường chỉ thấy chính mình
    scope === null ? undefined : scope.length ? inArray(employees.departmentId, scope) : eq(employees.id, u.employeeId ?? "00000000-0000-0000-0000-000000000000"),
  ];
  const items = await getDb()
    .select({
      id: employees.id,
      employeeCode: employees.employeeCode,
      fullName: employees.fullName,
      birthDate: employees.birthDate,
      phone: employees.phone,
      email: employees.email,
      jobTitle: employees.jobTitle,
      departmentId: employees.departmentId,
      departmentCode: departments.code,
      departmentName: departments.name,
      employmentStatus: employees.employmentStatus,
      hasAccount: sql<boolean>`${users.id} IS NOT NULL`,
    })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(users, eq(users.employeeId, employees.id))
    .where(and(...where))
    .orderBy(departments.sortOrder, asc(employees.employeeCode));
  return { items, total: items.length };
}

export async function getEmployee(ctx: Ctx, id: string) {
  const [e] = await getDb()
    .select({ e: employees, departmentName: departments.name, departmentCode: departments.code })
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(eq(employees.id, id));
  if (!e || (ctx.user.employeeId !== id && !isAdmin(ctx.user) && !canReadDept(ctx.user, e.e.departmentId))) throw notFound("Nhân sự");
  return { ...e.e, departmentName: e.departmentName, departmentCode: e.departmentCode };
}

async function assertPosition(conn: Conn, departmentId: string, jobTitle: string) {
  const ps = await conn.select().from(positions).where(and(eq(positions.departmentId, departmentId), eq(positions.isActive, true)));
  if (!ps.some((p) => p.name === jobTitle))
    throw invalid("INVALID_POSITION", `Chức danh "${jobTitle}" chưa có trong bộ phận đã chọn. Khai báo chức danh tại màn hình Bộ phận.`);
}

export async function createEmployee(ctx: Ctx, input: z.output<typeof zEmployee>) {
  return getDb().transaction(async (tx) => {
    await assertPosition(tx, input.departmentId, input.jobTitle);
    const [dup] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.employeeCode, input.employeeCode));
    if (dup) throw conflict("DUPLICATE_EMPLOYEE_CODE", `Mã nhân viên ${input.employeeCode} đã tồn tại.`);
    const [e] = await tx.insert(employees).values(input).returning();
    await tx.insert(groupMemberships).values({ employeeId: e!.id, departmentId: e!.departmentId, effectiveFrom: vnDate(), reason: "Tạo hồ sơ" });
    await audit(tx, ctx, { entity: "employee", entityId: e!.id, departmentId: e!.departmentId, action: "CREATE", new: input });
    return e;
  });
}

export const zEmployeeUpdate = zEmployeePatch.extend({
  reason: zOptText(500),
  /** Ngày bắt đầu ở nhóm mới khi chuyển nhóm; mặc định hôm nay */
  transferDate: zDate.optional(),
});

/** Giữ lịch sử nhóm: đóng nhóm cũ, mở nhóm mới; không sửa các kỳ đã khóa. */
async function transferGroup(tx: Conn, employeeId: string, departmentId: string, from: string, reason: string | null) {
  if (from > vnDate()) throw invalid("INVALID_DATES", "Ngày chuyển nhóm không được sau hôm nay.");
  const [cur] = await tx.select().from(groupMemberships).where(and(eq(groupMemberships.employeeId, employeeId), isNull(groupMemberships.effectiveUntil)));
  if (cur && from < cur.effectiveFrom) throw invalid("INVALID_DATES", `Ngày chuyển nhóm phải từ ${cur.effectiveFrom} trở đi.`);
  const [locked] = await tx
    .select({ m: monthlyReports.performanceMonth })
    .from(monthlyEmployeeScores)
    .innerJoin(monthlyReports, eq(monthlyReports.id, monthlyEmployeeScores.reportVersionId))
    .where(and(eq(monthlyEmployeeScores.employeeId, employeeId), eq(monthlyReports.status, "LOCKED"), gte(monthlyReports.performanceMonth, from.slice(0, 7))))
    .limit(1);
  if (locked) throw conflict("PERIOD_LOCKED", `Kỳ ${locked.m} của nhân viên đã khóa; chọn ngày chuyển sau kỳ đó.`);
  if (cur?.effectiveFrom === from) {
    await tx.update(groupMemberships).set({ departmentId, reason }).where(eq(groupMemberships.id, cur.id));
    return;
  }
  if (cur) await tx.update(groupMemberships).set({ effectiveUntil: addDays(from, -1) }).where(eq(groupMemberships.id, cur.id));
  await tx.insert(groupMemberships).values({ employeeId, departmentId, effectiveFrom: from, reason });
}

export async function updateEmployee(ctx: Ctx, id: string, input: z.output<typeof zEmployeePatch> & { reason?: string | null; transferDate?: string }) {
  const { reason, transferDate, ...patch } = input;
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(employees).where(eq(employees.id, id)).for("update");
    if (!old) throw notFound("Nhân sự");
    const dept = patch.departmentId ?? old.departmentId;
    if (patch.jobTitle || patch.departmentId) await assertPosition(tx, dept, patch.jobTitle ?? old.jobTitle);
    if (dept !== old.departmentId) {
      const [open] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(taskAssignments)
        .innerJoin(workPackages, eq(workPackages.id, taskAssignments.workPackageId))
        .where(and(eq(taskAssignments.employeeId, id), notInArray(taskAssignments.progressStatus, ["DA_NGHIEM_THU", "DA_HUY"])));
      if (open!.n) throw conflict("EMPLOYEE_HAS_OPEN_TASKS", `Nhân viên còn ${open!.n} việc chưa kết thúc tại bộ phận cũ. Nghiệm thu, chuyển giao hoặc hủy trước khi chuyển bộ phận.`);
      await transferGroup(tx, id, dept, transferDate ?? vnDate(), reason ?? null);
    }
    const [e] = await tx.update(employees).set({ ...patch, updatedAt: new Date() }).where(eq(employees.id, id)).returning();
    if (patch.employmentStatus === "INACTIVE" && old.employmentStatus !== "INACTIVE") {
      const [acc] = await tx.update(users).set({ isActive: false, updatedAt: new Date() }).where(eq(users.employeeId, id)).returning();
      if (acc) await revokeSessions(tx, acc.id);
    }
    const changed = Object.keys(patch) as (keyof typeof patch)[];
    await audit(tx, ctx, {
      entity: "employee",
      entityId: id,
      departmentId: dept,
      action: patch.employmentStatus === "INACTIVE" ? "DEACTIVATE" : "UPDATE",
      old: Object.fromEntries(changed.map((k) => [k, old[k]])),
      new: patch,
      reason,
    });
    return e;
  });
}

export const zImport = z.object({ csv: z.string().min(10).max(2_000_000), commit: z.boolean().default(false) });

/** Nhập nhân sự từ CSV theo đúng cột của tệp nguồn; xem trước rồi mới ghi. Không tự tạo tài khoản. */
export async function importEmployees(ctx: Ctx | null, input: z.output<typeof zImport>) {
  const rows = parseCsv(input.csv);
  if (!rows.length || !("employee_code" in rows[0]!) || !("full_name" in rows[0]!) || !("department_code" in rows[0]!))
    throw invalid("INVALID_CSV", "Tệp cần có các cột employee_code, full_name, department_code, job_title (tùy chọn: date_of_birth, phone, email).");
  return getDb().transaction(async (tx) => {
    const ds = new Map((await tx.select().from(departments)).map((d) => [d.code, d]));
    const existing = new Map((await tx.select().from(employees)).map((e) => [e.employeeCode, e]));
    const seen = new Set<string>();
    const result = { created: 0, updated: 0, unchanged: 0, errors: 0, rows: [] as { line: number; employeeCode: string; fullName: string; action: string; message?: string }[] };
    for (const [i, r] of rows.entries()) {
      const d = ds.get(r.department_code ?? "");
      const parsed = zEmployee.safeParse({
        employeeCode: r.employee_code,
        fullName: r.full_name,
        birthDate: r.date_of_birth || r.birth_date || null,
        phone: r.phone || null,
        email: r.email || null,
        jobTitle: r.job_title,
        departmentId: d?.id,
      });
      const info = { line: i + 2, employeeCode: r.employee_code ?? "", fullName: r.full_name ?? "" };
      const fail = (message: string) => {
        result.errors++;
        result.rows.push({ ...info, action: "ERROR", message });
      };
      if (!d) { fail(`Mã bộ phận "${r.department_code}" không tồn tại`); continue; }
      if (!parsed.success) { fail(parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")); continue; }
      const v = parsed.data;
      if (seen.has(v.employeeCode)) { fail("Trùng mã nhân viên trong tệp"); continue; }
      seen.add(v.employeeCode);
      const old = existing.get(v.employeeCode);
      if (old && old.departmentId !== v.departmentId) { fail("Khác bộ phận hiện tại; chuyển bộ phận phải thực hiện tại hồ sơ nhân sự"); continue; }
      // Không ghi đè dữ liệu đã có bằng ô trống của tệp nhập
      const patch = old
        ? Object.fromEntries((["fullName", "birthDate", "phone", "email", "jobTitle"] as const).filter((k) => v[k] && v[k] !== old[k]).map((k) => [k, v[k]]))
        : v;
      const action = !old ? "CREATE" : Object.keys(patch).length ? "UPDATE" : "UNCHANGED";
      result[action === "CREATE" ? "created" : action === "UPDATE" ? "updated" : "unchanged"]++;
      result.rows.push({ ...info, action, message: action === "UPDATE" ? `Cập nhật: ${Object.keys(patch).join(", ")}` : undefined });
      if (input.commit && action !== "UNCHANGED") {
        await tx.insert(positions).values({ departmentId: d.id, name: v.jobTitle }).onConflictDoNothing();
        if (old) await tx.update(employees).set({ ...patch, updatedAt: new Date() }).where(eq(employees.id, old.id));
        else {
          const [e] = await tx.insert(employees).values(v).returning();
          await tx.insert(groupMemberships).values({ employeeId: e!.id, departmentId: d.id, effectiveFrom: vnDate(), reason: "Nhập danh sách nhân sự" });
        }
      }
    }
    if (input.commit && result.errors) throw invalid("IMPORT_HAS_ERRORS", `Tệp còn ${result.errors} dòng lỗi, chưa ghi dữ liệu.`, result.rows.filter((r) => r.action === "ERROR"));
    if (input.commit) await tx.insert(importBatches).values({ kind: "EMPLOYEE", fileSha256: sha256(input.csv), summary: { created: result.created, updated: result.updated, unchanged: result.unchanged }, importedBy: ctx?.user.id ?? null });
    if (input.commit && result.created + result.updated)
      await audit(tx, ctx, { entity: "employee", action: "IMPORT", new: { created: result.created, updated: result.updated, unchanged: result.unchanged } });
    return { committed: input.commit, ...result };
  });
}

/* ---------- Tài khoản ---------- */
const zRoles = z.object({
  roles: z.array(z.enum(ROLES)).min(1, "Chọn ít nhất một vai trò"),
  departmentIds: z.array(z.guid()).default([]),
});
export const zUser = zRoles.extend({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9._@+-]{3,120}$/, "Tên đăng nhập 3–120 ký tự: chữ thường, số, . _ @ + -"),
  displayName: zText(2, 200),
  employeeId: z.guid().nullish(),
});
export const zUserPatch = z.object({ displayName: zText(2, 200).optional(), isActive: z.boolean().optional(), reason: zOptText(500) });
export { zRoles };

export async function listUsers() {
  const db = getDb();
  const today = vnDate();
  const [us, rs, ss, pending] = await Promise.all([
    db
      .select({
        id: users.id,
        login: users.login,
        displayName: users.displayName,
        employeeId: users.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        isActive: users.isActive,
        activated: sql<boolean>`${users.passwordHash} IS NOT NULL`,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(employees, eq(employees.id, users.employeeId))
      .orderBy(users.createdAt),
    db.select().from(userRoles),
    db
      .select({ userId: userDepartmentScopes.userId, id: departments.id, code: departments.code, name: departments.name })
      .from(userDepartmentScopes)
      .innerJoin(departments, eq(departments.id, userDepartmentScopes.departmentId))
      .where(or(isNull(userDepartmentScopes.effectiveUntil), gte(userDepartmentScopes.effectiveUntil, today))),
    db.select({ userId: passwordTokens.userId }).from(passwordTokens).where(and(isNull(passwordTokens.usedAt), gte(passwordTokens.expiresAt, new Date()))),
  ]);
  return us.map((u) => ({
    ...u,
    roles: rs.filter((r) => r.userId === u.id).map((r) => r.roleKey),
    scopes: ss.filter((s) => s.userId === u.id).map(({ id, code, name }) => ({ id, code, name })),
    hasPendingLink: pending.some((p) => p.userId === u.id),
  }));
}

async function applyRoles(tx: Conn, userId: string, employeeId: string | null, roles: Role[], departmentIds: string[]) {
  if (roles.includes("DEPARTMENT_MANAGER") && !departmentIds.length)
    throw invalid("SCOPE_REQUIRED", "Phụ trách bộ phận phải được gán ít nhất một bộ phận.");
  if (!roles.includes("DEPARTMENT_MANAGER") && departmentIds.length)
    throw invalid("SCOPE_NOT_ALLOWED", "Phạm vi bộ phận chỉ áp dụng cho vai trò Phụ trách bộ phận.");
  if (roles.includes("EMPLOYEE") && !employeeId) throw invalid("EMPLOYEE_REQUIRED", "Vai trò Nhân viên phải gắn với một hồ sơ nhân sự.");
  await tx.delete(userRoles).where(eq(userRoles.userId, userId));
  await tx.insert(userRoles).values([...new Set(roles)].map((roleKey) => ({ userId, roleKey })));
  const today = vnDate();
  const current = await tx
    .select()
    .from(userDepartmentScopes)
    .where(and(eq(userDepartmentScopes.userId, userId), or(isNull(userDepartmentScopes.effectiveUntil), gte(userDepartmentScopes.effectiveUntil, today))));
  for (const c of current.filter((x) => !departmentIds.includes(x.departmentId))) {
    // Kết thúc hiệu lực thay vì xóa; phạm vi vừa cấp trong ngày thì gỡ hẳn (nhật ký vẫn lưu)
    if (c.effectiveFrom >= today) await tx.delete(userDepartmentScopes).where(eq(userDepartmentScopes.id, c.id));
    else await tx.update(userDepartmentScopes).set({ effectiveUntil: addDays(today, -1) }).where(eq(userDepartmentScopes.id, c.id));
  }
  const add = [...new Set(departmentIds)].filter((d) => !current.some((c) => c.departmentId === d));
  if (add.length) await tx.insert(userDepartmentScopes).values(add.map((departmentId) => ({ userId, departmentId, effectiveFrom: today })));
}

export async function createUser(ctx: Ctx | null, input: z.output<typeof zUser>) {
  return getDb().transaction(async (tx) => {
    const [dup] = await tx.select().from(users).where(eq(users.login, input.login));
    if (dup) throw conflict("DUPLICATE_LOGIN", "Tên đăng nhập/email đã được sử dụng.");
    if (input.employeeId) {
      const [e] = await tx.select().from(employees).where(eq(employees.id, input.employeeId));
      if (!e) throw notFound("Nhân sự");
      const [taken] = await tx.select().from(users).where(eq(users.employeeId, input.employeeId));
      if (taken) throw conflict("EMPLOYEE_HAS_ACCOUNT", "Nhân sự này đã có tài khoản.");
    }
    const [u] = await tx.insert(users).values({ login: input.login, displayName: input.displayName, employeeId: input.employeeId ?? null }).returning();
    await applyRoles(tx, u!.id, u!.employeeId, input.roles, input.departmentIds);
    const activation = await issuePasswordToken(tx, u!.id, ctx?.user.id ?? null, 72);
    await audit(tx, ctx, { entity: "user", entityId: u!.id, action: "CREATE", new: input });
    return { id: u!.id, activationUrl: activation.url, expiresAt: activation.expiresAt };
  });
}

export async function updateUser(ctx: Ctx, id: string, input: z.output<typeof zUserPatch>) {
  if (id === ctx.user.id && input.isActive === false) throw conflict("SELF_LOCK", "Không thể tự vô hiệu hóa tài khoản của mình.");
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    if (!old) throw notFound("Tài khoản");
    const { reason, ...patch } = input;
    await tx.update(users).set({ ...patch, updatedAt: new Date() }).where(eq(users.id, id));
    if (patch.isActive === false) await revokeSessions(tx, id);
    await audit(tx, ctx, {
      entity: "user",
      entityId: id,
      action: patch.isActive === false ? "DEACTIVATE" : patch.isActive && !old.isActive ? "ACTIVATE" : "UPDATE",
      old: { displayName: old.displayName, isActive: old.isActive },
      new: patch,
      reason,
    });
  });
}

export async function setUserRoles(ctx: Ctx, id: string, input: z.output<typeof zRoles>) {
  if (id === ctx.user.id) throw conflict("SELF_ROLE_CHANGE", "Không thể tự thay đổi vai trò của chính mình.");
  return getDb().transaction(async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    if (!u) throw notFound("Tài khoản");
    const old = await tx.select({ r: userRoles.roleKey }).from(userRoles).where(eq(userRoles.userId, id));
    const oldScopes = await tx.select({ d: userDepartmentScopes.departmentId }).from(userDepartmentScopes).where(and(eq(userDepartmentScopes.userId, id), isNull(userDepartmentScopes.effectiveUntil)));
    await applyRoles(tx, id, u.employeeId, input.roles, input.departmentIds);
    await audit(tx, ctx, { entity: "user", entityId: id, action: "SET_ROLES", old: { roles: old.map((x) => x.r), departmentIds: oldScopes.map((x) => x.d) }, new: input });
  });
}

export async function resetUser(ctx: Ctx, id: string) {
  return getDb().transaction(async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, id));
    if (!u) throw notFound("Tài khoản");
    if (!u.isActive) throw conflict("USER_INACTIVE", "Tài khoản đang bị vô hiệu hóa.");
    const r = await issuePasswordToken(tx, id, ctx.user.id);
    await audit(tx, ctx, { entity: "user", entityId: id, action: "ISSUE_RESET_LINK" });
    return { activationUrl: r.url, expiresAt: r.expiresAt };
  });
}
