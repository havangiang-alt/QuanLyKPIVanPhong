/**
 * npm run db:seed:demo — dữ liệu GIẢ LẬP trong CSDL demo riêng. Mọi thao tác đi qua đúng service nghiệp vụ.
 * Tháng trước: 5 bộ phận theo quy chế cũ, đã khóa trọn quy trình. Tháng hiện tại: 7 nhóm theo quy tắc mới, đang chạy. Đặt DEMO_MONTH=YYYY-MM để đổi tháng đang chạy.
 */
import { selectDatabase } from "./env";

selectDatabase("demo");
const { eq, sql } = await import("drizzle-orm");
const { closeDb, getDb } = await import("../src/db");
const { appeals, departments, employees, jobVersions, jobs, kpiExceptions, kpiPolicies, taskAssignments, users, vehicleBookings } = await import("../src/db/schema");
const { Decimal, sumDec } = await import("../src/domain/kpi");
const { addDays, addMonths, fromVn, isoWeekday, vnDate, vnMonth, weekStartOf } = await import("../src/domain/time");
const { seedReference } = await import("../src/server/seed");
const { createSession, loadSession, revokeSessions } = await import("../src/server/session");
const { hashPassword, assertPasswordPolicy } = await import("../src/server/services/auth");
const { approveJobs, reviseJob } = await import("../src/server/services/catalog");
const { createAdjustment, createAppeal, createException, decideAdjustment, decideAppeal, decideException, actOnAppeal } = await import("../src/server/services/disputes");
const { acknowledge, completeUpload, reviewAssignment, storeUpload, submitAssignment, updateMyProgress, uploadIntent } = await import("../src/server/services/execution");
const { approveLock, createReport, previewMonth, submitReport } = await import("../src/server/services/monthly");
const { createEmployee, createUser, updateDepartment } = await import("../src/server/services/org");
const { decideSetting, proposeSetting } = await import("../src/server/services/period");
const { decidePolicy, decideTargets, proposeTarget } = await import("../src/server/services/policy");
const { createTask, publishPlan, zTask } = await import("../src/server/services/tasks");
const { createTemplate } = await import("../src/server/services/recurring");
const { createProposal, reportOverload } = await import("../src/server/services/coordination");
const { addShiftLog, createShifts, handOver, receive } = await import("../src/server/services/shifts");
const { createVehicle, createWeekTask, decideBooking, dispatchTrip, requestBooking, returnTrip } = await import("../src/server/services/vehicles");
const { createFinding, planInspection } = await import("../src/server/services/quality");
const { acknowledgeReport, setDelivery } = await import("../src/server/services/accounting");
const { SAFETY_ITEMS } = await import("../src/lib/vehicle-items");
type Ctx = import("../src/server/session").Ctx;
type Role = import("../src/domain/constants").Role;

const STAFF: Record<string, string[]> = {
  HC: ["Nhân viên hành chính", "Nhân viên hành chính", "Nhân viên hành chính"],
  NS: ["Nhân viên nhân sự", "Nhân viên nhân sự"],
  LX: ["Lái xe", "Lái xe"],
  LT: ["Lễ tân", "Lễ tân"],
  TV: ["Tạp vụ", "Tạp vụ", "Tạp vụ", "Tạp vụ"],
  BEP: ["Bếp chính", "Bếp chính", "Phụ bếp", "Phụ bếp", "Phụ bếp", "Phụ bếp", "Phụ bếp"],
  BV: ["Bảo vệ", "Bảo vệ", "Bảo vệ", "Bảo vệ", "Bảo vệ"],
};
/** Việc mẫu mỗi tuần cho một người: [mã, tiêu đề, số đơn vị, quy mô] */
const WORK: Record<string, [string, string, string, string][]> = {
  HC: [
    ["SK.02", "Xây dựng kịch bản sự kiện nội bộ", "1", "1.5"],
    ["HC03.01", "Hỗ trợ hồ sơ hành chính trong tuần", "3", "1"],
  ],
  LT: [["LET.01", "Trực quầy lễ tân", "5", "1"]],
  TV: [["TAP.01", "Vệ sinh khu vực làm việc", "4", "1"]],
  BEP: [["BEP.04", "Vệ sinh khu chế biến và dụng cụ bếp", "5", "1"]],
  BV: [["BAV.03", "Ghi nhật ký và bàn giao ca", "10", "1"]],
};
/** Việc mỗi tuần theo quy tắc 7 nhóm: không nhân số lượng */
const WORK7: Record<string, [string, string, string, string][]> = {
  HC: [
    ["SK.02", "Xây dựng kịch bản sự kiện nội bộ", "1", "1.5"],
    ["HC03.01", "Hỗ trợ hồ sơ hành chính trong tuần", "1", "1"],
  ],
  NS: [
    ["NS.03", "Sàng lọc hồ sơ ứng viên", "1", "1"],
    ["NS.10", "Cập nhật hồ sơ nhân sự trong tuần", "1", "1"],
  ],
  LX: [["LX.03", "Kiểm tra an toàn xe trong tuần", "1", "1"]],
  LT: [["LET.01", "Trực quầy lễ tân trong tuần", "1", "1"]],
  TV: [["TAP.01", "Vệ sinh khu vực làm việc trong tuần", "1", "1"]],
  BEP: [["BEP.04", "Vệ sinh khu chế biến và dụng cụ bếp trong tuần", "1", "1"]],
  BV: [["BAV.03", "Nhật ký và bàn giao ca trong tuần", "1", "1"]],
};
const OLD_GROUPS = ["HC", "LT", "TV", "BEP", "BV"];
const AREA: Record<string, string> = { NS: "Nhóm hồ sơ", LX: "Xe", HC: "Hồ sơ", LT: "Ca", TV: "Tầng", BEP: "Ca bếp", BV: "Chốt" };
const RATES = ["1", "0.7", "1", "1", "0.5"];

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error("Thiếu DEMO_PASSWORD trong .env (tự đặt, tối thiểu 10 ký tự, có chữ và số).");
  assertPasswordPolicy(password, "admin.demo");
  const db = getDb();
  const name = (await db.execute<{ n: string }>(sql`SELECT current_database() AS n`)).rows[0]!.n;
  if (!name.includes("demo") && name !== "kpi_test") throw new Error(`Từ chối: CSDL "${name}" không phải demo.`);
  if (await db.$count(users)) {
    const added = (await seedReference({ withEmployees: false })).added;
    if (added.departments + added.jobs + added.policies + added.reviews) console.log(`Đã bổ sung danh mục 7 nhóm vào CSDL demo hiện có: ${added.departments} nhóm, ${added.jobs} mã dự thảo, ${added.reviews} bản rà soát.`);
    console.log("CSDL demo đã có dữ liệu, giữ nguyên. Dùng `npm run db:reset:demo` nếu muốn làm lại từ đầu.");
    return;
  }
  await seedReference({ withEmployees: false });
  const month = process.env.DEMO_MONTH ?? vnMonth();
  const prev = addMonths(month, -1);

  /* ----- Tài khoản ----- */
  const hash = await hashPassword(password);
  const ctxOf = async (userId: string): Promise<Ctx> => {
    const token = await createSession(db, userId, null, "seed-demo");
    const user = (await loadSession(token))!;
    await revokeSessions(db, userId);
    return { user, requestId: "seed-demo", ip: null, userAgent: "seed-demo" };
  };
  const account = async (login: string, displayName: string, roles: Role[], departmentIds: string[] = [], employeeId?: string) => {
    const u = await createUser(null, { login, displayName, roles, departmentIds, employeeId });
    await db.update(users).set({ passwordHash: hash, passwordChangedAt: new Date() }).where(eq(users.id, u.id));
    return ctxOf(u.id);
  };
  const ds = await db.select().from(departments).orderBy(departments.sortOrder);
  const id = (code: string) => ds.find((d) => d.code === code)!.id;
  const admin = await account("admin.demo", "Quản trị DEMO", ["SYSTEM_ADMIN"]);
  const leader = await account("lanhdao.demo", "Lãnh đạo DEMO", ["COMPANY_LEADER"]);
  const qlHc = await account("phutrach.hc", "Phụ trách Hành chính DEMO", ["DEPARTMENT_MANAGER"], [id("HC")]);
  const qlLt = await account("phutrach.lt", "Phụ trách Lễ tân và Tạp vụ DEMO", ["DEPARTMENT_MANAGER"], [id("LT"), id("TV")]);
  const qlBep = await account("phutrach.bep", "Phụ trách Nhà bếp DEMO", ["DEPARTMENT_MANAGER"], [id("BEP")]);
  const qlBv = await account("phutrach.bv", "Phụ trách Bảo vệ DEMO", ["DEPARTMENT_MANAGER"], [id("BV")]);
  const head = await account("truongphong.hc", "Trưởng phòng Hành chính DEMO", ["OFFICE_HEAD"]);
  const accountant = await account("ketoan.demo", "Kế toán DEMO", ["ACCOUNTANT"]);
  const manager: Record<string, Ctx> = { NS: head, LX: head, HC: qlHc, LT: qlLt, TV: qlLt, BEP: qlBep, BV: qlBv };

  /* ----- Nhân sự giả lập ----- */
  type Person = { id: string; code: string; dept: string; i: number; ctx: Ctx };
  const people: Person[] = [];
  let n = 0;
  for (const d of ds) {
    await updateDepartment(admin, d.id, { positions: [...new Set(STAFF[d.code]!)] });
    for (const [i, jobTitle] of STAFF[d.code]!.entries()) {
      const code = `NV-DEMO-${String(++n).padStart(3, "0")}`;
      const fullName = `${d.name} DEMO ${String(i + 1).padStart(2, "0")}`;
      const e = await createEmployee(admin, { employeeCode: code, fullName, birthDate: null, phone: null, email: null, jobTitle, departmentId: d.id, employmentStatus: "ACTIVE" });
      people.push({ id: e!.id, code, dept: d.code, i, ctx: await account(`nhanvien.${d.code.toLowerCase()}${i + 1}`, fullName, ["EMPLOYEE"], [], e!.id) });
    }
  }

  /* ----- Quyết định trong phạm vi demo ----- */
  for (const [key, value] of Object.entries({ company_name: "CÔNG TY DEMO (dữ liệu giả lập)", pilot_start_month: prev, performance_month_rule: "END_DATE", appeal_submit_days: 7, appeal_resolve_days: 5, auto_accept_hours: 72, recurring_draft_enabled: true, vehicle_buffer_minutes: 30 })) {
    await proposeSetting(admin, key, value);
    await decideSetting(leader, key, { approve: true, reason: "Chỉ áp dụng trong môi trường demo" });
  }
  // Kỳ trước dựng lại hiện trạng đã duyệt theo quy chế cũ; ứng dụng không còn cho duyệt mới quy chế này
  await db.execute(sql`UPDATE kpi_policies SET approval_state = 'APPROVED', effective_from_month = ${prev}, approved_by = ${leader.user.id}, approved_at = now() WHERE calc_mode = 'LEGACY_5'`);
  const [policy] = await db.select().from(kpiPolicies).where(eq(kpiPolicies.calcMode, "KPI7"));
  await decidePolicy(leader, policy!.id, { approve: true, effectiveMonth: month, reason: "Chỉ áp dụng trong môi trường demo" });
  await reviseJob(head, "SK.02", {
    changes: {
      scaleUnit: "Số phân đoạn của kịch bản",
      scaleRules: { "1": "Đến 5 phân đoạn", "1.5": "Từ 6 đến 10 phân đoạn", "2": "Trên 10 phân đoạn" },
      criteria: [{ text: "Đủ nội dung được duyệt", critical: true }, { text: "Trình bày đúng mẫu, đúng hạn", critical: false }],
    },
    changeReason: "Bổ sung ngưỡng và tiêu chí (giả lập cho demo)",
  });
  await reviseJob(head, "TAP.01", { changes: { autoAccept: true }, changeReason: "Cho phép tự nghiệm thu khi không có ngoại lệ (demo)" });
  const draft = await db.select({ code: jobs.code }).from(jobs).innerJoin(jobVersions, eq(jobVersions.jobId, jobs.id)).where(eq(jobVersions.approvalState, "DRAFT"));
  // Giữ lại vài mã dự thảo để minh họa quy trình duyệt (ví dụ LET.07)
  const keep = ["LET.07", "LET.08", "BAV.08", "BAV.09", "BAV.10", "BEP.09", "HC03.03", "HCNS.03", "NS.09", "NS.11", "LX.06", "LX.10"];
  await approveJobs(leader, [...new Set(draft.map((d) => d.code))].filter((c) => !keep.includes(c)), prev, "Chỉ áp dụng trong môi trường demo");

  /* ----- Việc theo tuần ----- */
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const mondays = (m: string) => {
    const first = `${m}-01`;
    const out: string[] = [];
    for (let d = isoWeekday(first) === 1 ? first : addDays(weekStartOf(first), 7); addDays(d, 4).startsWith(m); d = addDays(d, 7)) out.push(d);
    return out;
  };
  const plan = async (week: string, list: Person[], publish = true, work = WORK7) => {
    for (const d of ds) {
      let planId: string | undefined;
      for (const p of list.filter((x) => x.dept === d.code))
        for (const [jobCode, title, unitQuantity, scaleFactor] of work[d.code]!) {
          const scopeKey = `${AREA[d.code]} ${p.i + 1}`;
          const r = await createTask(
            manager[d.code]!,
            zTask.parse({
              departmentCode: d.code,
              workWeekStart: week,
              jobCode,
              title: `${title} – ${scopeKey.toLowerCase()}`,
              expectedOutput: "Hoàn thành đủ khối lượng trong tuần, có ghi nhận tại sổ theo dõi.",
              checklist: ["Đủ khối lượng được giao", "Có ghi nhận kết quả"],
              startAt: fromVn(week, "08:00").toISOString(),
              dueAt: fromVn(addDays(week, 4), "17:00").toISOString(),
              unitQuantity,
              scaleFactor,
              scaleReason: scaleFactor === "1" ? null : "Nhiều phân đoạn, đã thống nhất với phụ trách",
              scopeKey,
              evidenceRequired: jobCode === "SK.02",
              assignees: [{ employeeId: p.id }],
            }),
            { history: true },
          );
          planId = r.workPlanId;
        }
      if (planId && publish) await publishPlan(manager[d.code]!, planId);
    }
  };
  type Row = { id: string; person: Person; evidence: boolean };
  const assignmentsOf = async (week: string): Promise<Row[]> => {
    const rows = await db.execute<{ id: string; employee_id: string; evidence_required: boolean }>(
      sql`SELECT a.id, a.employee_id, p.evidence_required FROM task_assignments a JOIN work_packages p ON p.id = a.work_package_id WHERE p.work_week_start = ${week} AND p.publish_state = 'PUBLISHED' ORDER BY p.created_at`,
    );
    return rows.rows.map((r) => ({ id: r.id, person: people.find((p) => p.id === r.employee_id)!, evidence: r.evidence_required }));
  };
  const start = async (r: Row, percent: number) => {
    await acknowledge(r.person.ctx, r.id);
    await updateMyProgress(r.person.ctx, r.id, { status: "DANG_THUC_HIEN", percent, note: "Bắt đầu thực hiện theo kế hoạch" });
  };
  const submit = async (r: Row) => {
    await start(r, 60);
    if (r.evidence) {
      const up = await uploadIntent(r.person.ctx, { assignmentId: r.id, fileName: "minh-chung-demo.png", byteSize: png.length });
      await storeUpload(r.person.ctx, up.id, new Blob([png]).stream());
      await completeUpload(r.person.ctx, up.id);
    }
    await submitAssignment(r.person.ctx, r.id, { completionNote: "Đã hoàn thành đủ khối lượng, kính đề nghị nghiệm thu." });
  };
  const review = async (r: Row, rate: string) => {
    const [c] = (await db.execute<{ n: number }>(sql`SELECT jsonb_array_length(p.criteria_snapshot) AS n FROM task_assignments a JOIN work_packages p ON p.id = a.work_package_id WHERE a.id = ${r.id}`)).rows;
    const criteriaPassed = c!.n ? Array.from({ length: c!.n }, (_, i) => i === 0 || rate === "1") : null;
    return reviewAssignment(manager[r.person.dept]!, r.id, { outcome: "ACCEPT", acceptanceRate: rate, comment: rate === "1" ? "Đạt yêu cầu" : "Còn thiếu sót so với tiêu chuẩn nghiệm thu, cần cải thiện.", criteriaPassed });
  };

  /* ----- Tháng trước: đi hết quy trình và khóa ----- */
  const weeksPrev = mondays(prev).slice(0, 3);
  const oldStaff = people.filter((p) => OLD_GROUPS.includes(p.dept));
  for (const w of weeksPrev) await plan(w, oldStaff, true, WORK);
  let k = 0;
  for (const w of weeksPrev)
    for (const r of await assignmentsOf(w)) {
      await submit(r);
      await review(r, RATES[(r.person.i + (k++ % 4 === 0 ? 1 : 0)) % RATES.length]!);
    }
  const targetIds: string[] = [];
  for (const p of oldStaff) {
    const rows = await db.execute<{ pts: string }>(sql`SELECT a.assigned_points_snapshot AS pts FROM task_assignments a JOIN work_packages w ON w.id = a.work_package_id WHERE a.employee_id = ${p.id} AND w.performance_month = ${prev}`);
    const g = sumDec(rows.rows.map((x) => x.pts));
    // Người cuối của Nhà bếp có mục tiêu cao hơn điểm giao để minh họa ngoại lệ
    const t = p.code === "NV-DEMO-016" ? g.plus(15) : g;
    const made = await proposeTarget(manager[p.dept]!, p.id, prev, { monthlyPoints: t.toFixed(), reason: "Mục tiêu giả lập cho demo" });
    targetIds.push(made.id);
  }
  await decideTargets(leader, targetIds, true, null);

  const short = people.find((p) => p.code === "NV-DEMO-016")!;
  const ex = await createException(manager.BEP!, { employeeId: short.id, performanceMonth: prev, exceptionType: "VALID_LEAVE", reason: "Nghỉ phép hợp lệ một tuần nên khối lượng giao thấp hơn mục tiêu", proposedResolution: "Giảm mục tiêu tương ứng số ngày nghỉ" });
  const given = await db.execute<{ g: string }>(sql`SELECT sum(a.assigned_points_snapshot)::text AS g FROM task_assignments a JOIN work_packages w ON w.id = a.work_package_id WHERE a.employee_id = ${short.id} AND w.performance_month = ${prev}`);
  await decideException(leader, ex!.id, { approve: true, resolution: "ADJUST_TARGET", newTarget: new Decimal(given.rows[0]!.g).toFixed(), reason: "Chấp thuận theo đơn nghỉ phép" });

  const bonus = await createAdjustment(manager.LT!, { employeeId: people.find((p) => p.dept === "LT")!.id, performanceMonth: prev, adjustmentKind: "BONUS", amount: "3", reason: "Chủ động hỗ trợ sự kiện ngoài giờ", sourceRef: "Biên bản sự kiện nội bộ số 01-DEMO", sourceAssignmentId: null });
  await decideAdjustment(leader, bonus!.id, { approve: true, reason: null });

  const [low] = await db.execute<{ id: string; employee_id: string }>(
    sql`SELECT a.id, a.employee_id FROM task_assignments a JOIN task_reviews r ON r.id = a.current_review_id JOIN work_packages p ON p.id = a.work_package_id JOIN departments d ON d.id = p.department_id WHERE r.acceptance_rate = 0.7 AND d.code = 'TV' ORDER BY p.created_at LIMIT 1`,
  ).then((r) => r.rows);
  if (low) {
    const who = people.find((p) => p.id === low.employee_id)!;
    const a = await createAppeal(who.ctx, { assignmentId: low.id, reason: "Khu vực phát sinh thêm do sửa chữa, đã báo phụ trách trong ca." });
    await actOnAppeal(manager.TV!, a.id, { action: "RESPOND", text: "Ghi nhận có phát sinh, kính trình lãnh đạo xem xét." });
    await decideAppeal(leader, a.id, { outcome: "DECIDED", newRate: "1", reason: "Có căn cứ phát sinh khách quan, điều chỉnh mức nghiệm thu." });
  }
  for (const d of ds.filter((x) => OLD_GROUPS.includes(x.code))) {
    const rep = await createReport(manager[d.code]!, { departmentId: d.id, month: prev, managerNote: "Số liệu giả lập để minh họa quy trình.", employeeNotes: {} });
    await submitReport(manager[d.code]!, rep.id);
    const view = await previewMonth(leader, d.id, prev);
    if (view.blockers.length) throw new Error(`Demo ${d.code}: ${view.blockers.map((b) => b.message).join(" | ")}`);
    await approveLock(leader, rep.id, { expectedHash: view.hash, note: "Phê duyệt trong môi trường demo" });
    if (d.code === "HC" || d.code === "LT") await acknowledgeReport(accountant, rep.id);
    if (d.code === "HC") await setDelivery(accountant, rep.id, { status: "PROCESSED", note: "Đã đối chiếu (demo)" });
  }

  /* ----- Tháng hiện tại: nhiều trạng thái khác nhau ----- */
  const targets: string[] = [];
  for (const p of people) {
    const t = await proposeTarget(manager[p.dept]!, p.id, month, { monthlyPoints: { HC: "40", NS: "30", LX: "30", LT: "18", TV: "18", BEP: "18", BV: "12" }[p.dept]!, reason: "Mục tiêu giả lập cho demo" });
    // Bộ phận Bảo vệ để lại chờ duyệt, minh họa điều kiện chặn khóa kỳ
    if (p.dept !== "BV") targets.push(t.id);
  }
  await decideTargets(leader, targets, true, null);
  const today = vnDate();
  const weeks = mondays(month);
  const past = weeks.filter((w) => addDays(w, 4) < today).slice(-2);
  // Thứ Bảy, Chủ nhật: tuần này đã qua hạn thứ Sáu nên đã nằm trong các tuần cũ, không lập kế hoạch lần nữa.
  const now = weeks.find((w) => w <= today && addDays(w, 4) >= today);
  const next = weeks.find((w) => w > today);
  for (const w of past) {
    await plan(w, people);
    for (const [i, r] of (await assignmentsOf(w)).entries()) {
      if (w === past.at(-1) && i % 9 === 4) {
        await start(r, 40); // quá hạn
        continue;
      }
      await submit(r);
      if (w === past.at(-1) && i % 5 === 2) continue; // chờ nghiệm thu
      if (i % 11 === 7) {
        await reviewAssignment(manager[r.person.dept]!, r.id, { outcome: "RETURN_FOR_REVISION", criteriaPassed: null, comment: "Bổ sung sổ theo dõi của ngày thứ Năm." });
        continue;
      }
      await review(r, RATES[(r.person.i + i) % RATES.length]!);
    }
  }
  if (now) {
    await plan(now, people);
    for (const [i, r] of (await assignmentsOf(now)).entries()) {
      if (i % 4 === 3) continue;
      if (i % 6 === 5) await submit(r);
      else await start(r, 20 + (i % 4) * 20);
    }
  }
  if (next) await plan(next, people.filter((p) => p.dept === "HC" || p.dept === "LT"), false);

  const [seventy] = await db.execute<{ id: string; employee_id: string }>(
    sql`SELECT a.id, a.employee_id FROM task_assignments a JOIN task_reviews r ON r.id = a.current_review_id JOIN work_packages p ON p.id = a.work_package_id WHERE r.acceptance_rate < 1 AND p.performance_month = ${month} ORDER BY p.created_at LIMIT 1`,
  ).then((r) => r.rows);
  if (seventy) await createAppeal(people.find((p) => p.id === seventy.employee_id)!.ctx, { assignmentId: seventy.id, reason: "Đề nghị xem lại mức nghiệm thu vì đã bổ sung hồ sơ đầy đủ." });
  await createException(manager.TV!, { employeeId: people.filter((p) => p.dept === "TV")[3]!.id, performanceMonth: month, exceptionType: "WORKLOAD_SHORTAGE", reason: "Khu vực phụ trách đóng cửa sửa chữa hai tuần", proposedResolution: "Xem xét giảm mục tiêu tháng" });

  /* ----- Vận hành: ca trực, xe, kiểm tra, đề xuất ----- */
  const by = (d: string) => people.filter((p) => p.dept === d);
  const [g1, g2, g3] = by("BV");
  const week0 = weekStartOf(today);
  const checklist = ["Sổ trực", "Chìa khóa, bộ đàm", "Tình trạng cổng và camera"];
  const shift = async (p: Person, day: string, name: string, from: string, hours: number) => {
    const s = fromVn(day, from);
    return (await createShifts(manager.BV!, { departmentId: id("BV"), employeeId: p.id, name, site: "Cổng chính", startAt: s.toISOString(), endAt: new Date(s.getTime() + hours * 3600_000).toISOString(), checklist, repeatDays: 1 })).ids[0]!;
  };
  for (let i = -2; i < 5; i++) {
    const day = addDays(today, i);
    const trio = [g1!, g2!, g3!].map((_, k) => [g1!, g2!, g3!][(k + i + 6) % 3]!);
    const s1 = await shift(trio[0]!, day, "Ca sáng", "06:00", 8);
    const s2 = await shift(trio[1]!, day, "Ca chiều", "14:00", 8);
    if (i < 0) {
      const bad = i === -1;
      const h = await handOver(trio[0]!.ctx, s1, { toShiftId: s2, checklist: checklist.map((text, n) => ({ text, ok: !(bad && n === 1), note: null })), exceptions: bad ? "Một bộ đàm hết pin, đang sạc tại phòng trực" : null });
      if (!bad) await receive(trio[1]!.ctx, h.id, { agree: true, note: "Đã kiểm tra đủ" });
      else await addShiftLog(trio[0]!.ctx, s1, { kind: "INCIDENT", severity: "MINOR", content: "Đèn khu gửi xe chập chờn, đã báo kỹ thuật" });
    }
  }
  const car = await createVehicle(head, { plate: "29A-DEMO.01", name: "Xe 7 chỗ", seats: 7, odometer: 45200, inspectionUntil: addDays(today, 200), insuranceUntil: addDays(today, 25), nextServiceDate: addDays(today, 40), nextServiceOdo: 50000 });
  await createVehicle(head, { plate: "29A-DEMO.02", name: "Xe 5 chỗ", seats: 5, odometer: 81000, inspectionUntil: addDays(today, -3), insuranceUntil: addDays(today, 90), nextServiceDate: null, nextServiceOdo: null });
  const [d1] = by("LX");
  const asker = by("HC")[0]!.ctx;
  const trip = async (day: string, from: string, hours: number, destination: string, state: "REQUESTED" | "APPROVED" | "RETURNED", km = 30) => {
    const s = fromVn(day, from);
    const end = new Date(s.getTime() + hours * 3600_000);
    const b = await requestBooking(asker, { vehicleId: car.id, tripKind: "NORMAL", purpose: "Công tác theo kế hoạch tuần", destination, passengers: 2, startAt: s.toISOString(), endAt: end.toISOString() });
    if (state === "REQUESTED") return;
    await decideBooking(head, b.id, { approve: true, driverId: d1!.id, bufferReason: null, note: null });
    if (state === "APPROVED") return;
    const [v] = (await db.execute<{ odometer: number }>(sql`SELECT odometer FROM vehicles WHERE id = ${car.id}`)).rows;
    await dispatchTrip(d1!.ctx, b.id, { odoStart: v!.odometer, items: SAFETY_ITEMS.map((x) => ({ text: x.text, ok: true, note: null })), note: null });
    await returnTrip(d1!.ctx, b.id, { odoEnd: v!.odometer + km, costs: [{ label: "Phí cầu đường", amount: "35000" }], note: null });
    await db.update(vehicleBookings).set({ departedAt: s, returnedAt: end }).where(eq(vehicleBookings.id, b.id));
  };
  const lastWeek = addDays(week0, -7);
  if (addDays(lastWeek, 6).startsWith(month) && d1) {
    for (const [i, to] of ["Sở Công Thương", "Nhà máy số 2", "Sân bay"].entries()) await trip(addDays(lastWeek, i), "08:00", 3, to, "RETURNED", 24 + i * 10);
    await createWeekTask(head, { driverId: d1.id, weekStart: lastWeek, scaleFactor: "1", scaleReason: null });
  }
  await trip(addDays(today, 1), "08:00", 3, "Khu công nghiệp phía Bắc", "APPROVED");
  await trip(addDays(today, 2), "13:30", 2, "Văn phòng đối tác", "REQUESTED");
  await planInspection(head, { departmentId: id("TV"), area: "Khu vệ sinh tầng 2", checklist: ["Sàn khô sạch", "Đủ giấy và xà phòng", "Không có mùi"], inspectorId: by("HC")[1]!.id, plannedDate: today });
  await createFinding(head, { departmentId: id("BEP"), responsibleId: by("BEP")[2]!.id, description: "Tủ mát chưa ghi nhiệt độ ngày hôm qua", severity: "MINOR", dueDate: addDays(today, 2) });
  const nsWeek = next ?? now ?? addDays(week0, 7);
  await createProposal(by("NS")[0]!.ctx, { weekStart: nsWeek, jobCode: "NS.01", title: "Chuẩn hóa yêu cầu tuyển một lái xe", expectedOutput: "Phiếu yêu cầu tuyển dụng có xác nhận của đầu mối", scaleFactor: "1", scaleReason: null, scopeKey: "Vị trí lái xe", dueDate: addDays(nsWeek, 4), note: null, backfillReason: null });
  if (now) await reportOverload(by("HC")[1]!.ctx, { weekStart: now, reason: "Hai việc cùng đến hạn thứ Sáu, đề nghị giãn hạn một việc" });

  const desk = people.filter((p) => p.dept === "LT");
  for (const p of desk)
    await createTemplate(manager.LT!, { departmentId: id("LT"), jobCode: "LET.01", title: `Trực quầy lễ tân – ca ${p.i + 1}`, expectedOutput: "Đủ số ca trực, có sổ bàn giao", checklist: ["Có mặt đúng ca", "Bàn giao sổ"], scaleFactor: "1", scaleReason: null, scopeKey: `Ca ${p.i + 1}`, startWeekday: 1, dueWeekday: 5, evidenceRequired: false, assigneeIds: [p.id], recurrence: "WEEKLY" });

  const count = {
    employees: await db.$count(employees),
    assignments: await db.$count(taskAssignments),
    appeals: await db.$count(appeals),
    exceptions: await db.$count(kpiExceptions),
  };
  console.log(`Đã tạo dữ liệu DEMO: ${count.employees} nhân sự giả lập, ${count.assignments} lượt việc, ${count.appeals} khiếu nại, ${count.exceptions} ngoại lệ.`);
  console.log(`Tháng ${prev}: đã khóa 5 bộ phận theo quy chế cũ. Tháng ${month}: 7 nhóm đang thực hiện theo quy tắc mới.`);
  console.log("Tài khoản: admin.demo, lanhdao.demo, truongphong.hc, ketoan.demo, phutrach.hc|lt|bep|bv, nhanvien.hc1 … nhanvien.bv5 (mật khẩu: DEMO_PASSWORD trong .env).");
}

try {
  await main();
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await closeDb();
}
