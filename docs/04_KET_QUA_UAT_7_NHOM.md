# Kết quả 50 kịch bản UAT 7 nhóm

Chạy ngày 15/12/2026 trên PostgreSQL 16 thật, qua đúng API của ứng dụng. Đây là kiểm thử tự động do máy chạy, **chưa phải nghiệm thu của người dùng**.

- **PASS**: có ca kiểm thử tự động đạt trong `tests/integration/kpi7.test.ts` (tên ca ở cột Bằng chứng).

| Mã | Ưu tiên | Kịch bản | Kết quả | Bằng chứng | Ghi chú |
|---|---|---|---|---|---|
| UT-001 | P0 | Điểm D4 Q1.5 R70 1 người | PASS | UT-001/UT-002 |  |
| UT-002 | P0 | Điểm D4 Q2 R70 | PASS | UT-001/UT-002 |  |
| UT-003 | P0 | Share .5/.5 D5 Q1 R100/70 | PASS | UT-003/UT-004 |  |
| UT-004 | P0 | Share >100% khi duyệt | PASS | UT-003/UT-004 | Trả 422 INVALID_ALLOCATION thay cho 409 SHARE_INVALID |
| UT-005 | P0 | Nghiệm thu lại 70->100 | PASS | UT-005 |  |
| UT-006 | P0 | Thay phiên bản độ khó sau giao | PASS | UT-006 |  |
| UT-007 | P0 | ABC 100/80: đạt 100% | PASS | UT-009/033/034 |  |
| UT-008 | P0 | Điểm đạt 120/100 | PASS | UT-009/033/034 |  |
| UT-009 | P0 | Target 0/missing | PASS | UT-009/033/034 |  |
| UT-010 | P0 | Nghỉ hợp lệ trọn tháng | PASS | UT-010 |  |
| UT-011 | P0 | NV1 GET KPI NV2 | PASS | UT-011/UT-012 |  |
| UT-012 | P0 | Peer xem lịch nhóm | PASS | UT-011/UT-012 |  |
| UT-013 | P0 | Kế toán mở báo cáo DRAFT | PASS | UT-013/015 |  |
| UT-014 | P0 | IT phê duyệt điểm | PASS | UT-014 |  |
| UT-015 | P0 | Export download qua ID đoán | PASS | UT-013/015 |  |
| UT-016 | P0 | Upload evidence người khác | PASS | UT-016 |  |
| UT-017 | P0 | Weekly carryover | PASS | UT-017 |  |
| UT-018 | P1 | HC/NS/LX đề xuất plan | PASS | UT-018 + e2e 04 |  |
| UT-019 | P1 | 4 group recurring draft | PASS | UT-019 |  |
| UT-020 | P0 | Recurring checklist tick | PASS | UT-020/021/022 |  |
| UT-021 | P0 | Autoaccept recurring no exception | PASS | UT-020/021/022 |  |
| UT-022 | P0 | Autoaccept có violation | PASS | UT-020/021/022 |  |
| UT-023 | P0 | Chuyến xe thường 5 trip cùng tuần | PASS | UT-023/024/028 |  |
| UT-024 | P0 | Chuyến đặc biệt LX.02 | PASS | UT-023/024/028 |  |
| UT-025 | P0 | 2 booking same car exact overlap | PASS | UT-025 |  |
| UT-026 | P0 | Xe blocked safety/expired docs | PASS | UT-026 + e2e 04 |  |
| UT-027 | P1 | Buffer time overlap | PASS | UT-027 |  |
| UT-028 | P1 | Nhân viên lái xe nhập kết thúc muộn | PASS | UT-023/024/028 |  |
| UT-029 | P0 | Bàn giao BV 2 người | PASS | UT-029/UT-030 + e2e 04 |  |
| UT-030 | P0 | Mạo danh ký nhận người ca sau | PASS | UT-029/UT-030 |  |
| UT-031 | P1 | Thay đổi ca trước sau | PASS | UT-031 | Đổi ca không tự đổi mục tiêu; điều chỉnh mục tiêu đi qua ngoại lệ do lãnh đạo duyệt |
| UT-032 | P1 | Overtime | PASS | UT-042/UT-032 |  |
| UT-033 | P0 | Chốt tháng khi unresolved tasks | PASS | UT-009/033/034 |  |
| UT-034 | P0 | Chốt tháng có dispute mở | PASS | UT-009/033/034 |  |
| UT-035 | P0 | Month approved then ordinary edit | PASS | UT-035/039 |  |
| UT-036 | P0 | Correction postlock | PASS | UT-036/037/038 |  |
| UT-037 | P0 | Accountant nhận V1 V2 | PASS | UT-037 + e2e 04 |  |
| UT-038 | P1 | V1 processed V2 diff | PASS | UT-036/037/038 |  |
| UT-039 | P0 | Report sum ledger vs detail | PASS | UT-035/039 |  |
| UT-040 | P1 | Urgent replanning | PASS | UT-040 |  |
| UT-041 | P1 | Overload request | PASS | UT-041 |  |
| UT-042 | P1 | Target adjustment valid leave | PASS | UT-042 |  |
| UT-043 | P1 | Mid-month group transfer | PASS | UT-043 |  |
| UT-044 | P0 | Exit revokes access | PASS | UT-044 |  |
| UT-045 | P0 | Import duplicate code/invalid D | PASS | UT-045/046 |  |
| UT-046 | P0 | Import attempts overwrite accepted | PASS | UT-045/046 |  |
| UT-047 | P1 | Notification sent vs read vs confirm | PASS | UT-047 |  |
| UT-048 | P1 | Same idempotency key accept retry | PASS | UT-048/UT-049 |  |
| UT-049 | P0 | Concurrency double accept | PASS | UT-048/UT-049 |  |
| UT-050 | P0 | Backup/restore and reconciliation | PASS | Diễn tập thủ công | `npm run backup` và `npm run restore` trên CSDL chính thức và demo: 32 bảng, dữ liệu điểm khớp |
