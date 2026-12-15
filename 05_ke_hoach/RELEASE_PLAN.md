# KẾ HOẠCH TRIỂN KHAI THEO ĐIỂM NGHIỆM THU

| Giai đoạn | Sản phẩm bắt buộc | Bằng chứng hoàn thành |
|---|---|---|
| M0 — Data/infra | Repo, Docker, DB, migration, importer 64 mã/5 bộ phận/21 người, config pilot | Seed kiểm tra count, import idempotent |
| M1 — Auth/RBAC | Đăng nhập, đổi/reset mật khẩu, user CRUD, nhân sự, scope bộ phận | Unit/integration test 401/403/IDOR, role matrix |
| M2 — Catalog/Policy | Catalog có version, đề xuất-duyệt, mục tiêu tháng, ABC config | 38 mã draft không giao official; ngưỡng 90 không chồng |
| M3 — Weekly work | Kế hoạch/giao tuần, nhiều người chia điểm, trạng thái/tiến độ/file | Giao việc và minh chứng end-to-end trên DB thật |
| M4 — Reviews/Appeals | Nghiệm thu, mức R, trả lại, khiếu nại, ngoại lệ, điểm điều chỉnh | Review + appeal + ngoại lệ có audit; test điểm đúng |
| M5 — Monthly closing | Tổng hợp tháng, duyệt/khóa, PDF/XLSX/CSV, dashboard | UAT tháng hoàn chỉnh, chặn nháp, hash báo cáo |
| M6 — Pilot hardening | Bảo mật, backup/restore, hiệu năng, hướng dẫn và UAT ký nhận | UAT P0 pass; không có lỗi nghiêm trọng chưa xử lý |

**Chú ý:** Từng giai đoạn có thể hoàn thiện trước khi chủ doanh nghiệp điền điểm KPI, nhưng các màn hình cần dữ liệu chưa duyệt phải luôn ghi “Dự thảo/Chưa đủ căn cứ”. Việc kết thúc M6 **không** đồng nghĩa đã có quyết định áp dụng KPI vào lương; muốn tích hợp lương phải có phạm vi/pháp lý riêng.
