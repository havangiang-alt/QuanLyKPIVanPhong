# Kiểm kê repo bắt buộc trước khi code
- [ ] Branch/commit hiện tại, backup/staging snapshot, trạng thái migration; không thao tác lên production trực tiếp.
- [ ] Framework frontend/backend, routing, runtime, package manager, lockfile, DB engine, ORM.
- [ ] Mô hình User/Employee/Department/Role, scope, SSO, session, permissions từng endpoint.
- [ ] Bảng KPI catalog/target/task/acceptance/report cũ, status enums, điểm/đơn vị cũ, constraints.
- [ ] Các luồng thực tế UI: giao tuần, pending, evidence, approval, dashboard, month close, export.
- [ ] Các cron jobs tuần, auto-accept, đồng bộ lịch xe/ca, notification, queue.
- [ ] Kiểm kê data production có version đã khóa, dữ liệu trùng, liên kết file minh chứng và xử lý PII.
- [ ] Chạy baseline lint/typecheck/unit/integration/build; lưu actual logs.
- [ ] Xuất `docs/KPI7_GAP_ANALYSIS.md` và `docs/KPI7_ADR.md`; không tự thay policy.
- [ ] Đối chiếu mọi mã FR và UT trong các files CSV.

## Quy tắc tương thích
Ưu tiên ALTER ADDITIVE migration và mapping table; tuyệt đối không drop bảng/column cũ trước giai đoạn quan sát, không sửa report đã phát hành, không thay ID người dùng; rollback deploy tách khỏi rollback dữ liệu; xử lý backward-compatible API nếu client cũ còn hoạt động.
