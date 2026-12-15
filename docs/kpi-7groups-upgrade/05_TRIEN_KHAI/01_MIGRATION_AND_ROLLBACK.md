# NÂNG CẤP KHÔNG MẤT DỮ LIỆU / ROLLBACK
**Điều kiện bắt buộc:** Claude Code phải kiểm tra schema và trạng thái deploy thật; các bước dưới đây là khuôn quy trình.

1. Tạo branch `feature/kpi-7-groups`; snapshot schema và backup DB + object storage; thử RESTORE trên staging. Ghi commit SHA, migration baseline, row counts và checksums dữ liệu KPI cũ.
2. Tạo mapping data: `legacy_group -> new_group`, `legacy_job -> new_catalog/code/version`, `legacy_tasks -> task_id`, `legacy_report -> immutable_report_v1`, `legacy_calc_mode` (`LEGACY_26`, `LEGACY_5`, `NEW_7`) theo kỳ. Nếu không đối chiếu được thì `MAPPING_REVIEW`, không tự gán.
3. Chạy expand migrations: add new tables/columns nullable, indexes concurrently nếu cần, không drop cũ. Seed 7 groups idempotent, import catalog với status DRAFT, gắn source provenance. Không create user password mặc định.
4. Backfill trong transaction/batches: đảm bảo row count, hash, references, decimal; đọc song song old/new (nếu cần) để so sánh; không tính lại historical locked points.
5. Feature-flag pilot 7-group, enable progressively by capabilities; user cũ dùng được screens cũ nếu chưa migrate; reconsistency test tasks and reports before switching.
6. Smoke tests: auth, employee own KPI, head all groups, leadership approval, accountant V1/V2, overlapping vehicle schedule, recurring guard, import preview, employee exit.
7. Rollback deploy: disable feature flag, point app to compatible schema; **không drop new tables** nếu đã ghi dữ liệu mới; rollback dữ liệu chỉ theo change plan/approval và backup verified. Reconcile outbox, jobs and dedupe keys before retry.
8. Pilot entire 7 groups min 1 month, parallel old reporting; official go-live by leadership. No official salary use from pilot.

Deliver migration scripts, validation SQL, actual counts, before/after screenshots, test logs, rollback README, and `docs/KPI7_ADR.md`.
