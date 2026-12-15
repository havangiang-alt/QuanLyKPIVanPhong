# HƯỚNG DẪN KIỂM THỬ, UAT VÀ ĐIỀU KIỆN BÀN GIAO

Tệp `UAT_CASES.csv` gồm testcase cho **55 yêu cầu chức năng** và các kiểm thử xuyên suốt (không phải bằng chứng đã kiểm thử Web App). Kết quả mặc định `NOT_RUN` cho đến khi Claude lập trình và chạy thật.

## Ưu tiên nghiệm thu
- **P0:** phải PASS trước khi cho nhân viên dùng trong kỳ thử: Auth + RBAC trên API, import đúng seed, 38 mã draft chặn, đăng nhập và phân quyền, kế hoạch tuần, điểm Decimal, bằng chứng, nghiệm thu, khiếu nại, cấu hình T và ABC, duyệt/khóa, file export.
- **P1:** audit nâng cao, sao lưu, nhắc việc, bulk import, so sánh lịch sử, khả năng vận hành ổn định. Các P1 có thể triển khai theo backlog sau P0 nhưng phải có vận hành an toàn cơ bản trước pilot.
- **P2:** tích hợp SSO và phần mềm kế toán theo hệ thống bên ngoài, không tự phát triển payroll.

## Tiêu chí chất lượng định lượng đề xuất
1. Test reference calculator `test_reference_calculator.py`: pass 100%; đối chiếu backend trả đúng ít nhất 12 bộ dữ liệu biên trong KPI_RULEBOOK.
2. Tất cả UAT P0 pass bằng bằng chứng lệnh/test và ảnh giao diện; không được ghi “PASS” nếu mới chạy mock API.
3. Test IDOR phải không lộ data ngoài scope; test file download phải kiểm quyền cả ở API và storage.
4. Test update user/job đã dùng đảm bảo giữ lịch sử; không xóa nhân viên/điểm đã phát hành.
5. Môi trường demo import đúng 64/21/5 và không mặc định `T` của người thật; 38 mã chờ duyệt.
6. Chỉ xuất chính thức sau khi có lãnh đạo duyệt và khóa, có mã phiên bản/hash; chứng minh bằng test `UAT-REP-02/03`.
7. PDF A4 ngang đủ cột, tiếng Việt không lỗi font; XLSX mở bằng Excel; CSV BOM UTF-8, không có dữ liệu cá nhân không cần thiết.
8. `npm run build`, test lint, test migration, test seed lặp, reset demo tách khỏi data thật đều pass; có hướng dẫn khôi phục.

## Vấn đề cần ghi trong biên bản UAT
Ngày, phiên bản app, DB migration version, phiên bản catalog, policy, số lượng nhân sự/việc, danh sách testcase FAIL và lỗi tái hiện, người xác nhận. Người dùng ký duyệt UAT nghiệp vụ **khác** với việc kỹ thuật tự chạy unit test.
