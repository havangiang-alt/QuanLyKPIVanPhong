# HƯỚNG DẪN NẠP DỮ LIỆU DEMO AN TOÀN

1. `seed/public/departments.json`: 5 bộ phận được lấy từ danh mục nguồn.
2. `seed/public/jobs_64.json`: giữ nguyên 64 mã, mô tả đã chuẩn hóa, đơn vị, D, điều kiện nghiệm thu. **Không tự nâng DRAFT thành APPROVED**. 26 mã có `policy_approved=true`; 38 mã còn lại `false`.
3. `seed/private/employees_21_from_source.csv`: nhập vào `employees` 21 nhân sự có thật, chức danh và thông tin liên hệ đã có. Không bật login, ngày sinh và mục tiêu tháng giữ trống.
4. `seed/public/kpi_policy_draft.json`: chỉ là cấu hình quy chế thử 2 tháng; khi chạy thực tế lãnh đạo phải duyệt phiên bản và kỳ.
5. `seed/public/demo_scenarios.json`: những tình huống tính điểm **GIẢ LẬP** để kiểm thử, không được lưu như công việc thực tế của 21 người.
6. Công cụ importer phải hỗ trợ `--dry-run`, mapping cột, `--upsert`, kiểm tra mã trùng, tạo transaction, log kết quả và `--sandbox` nếu dùng scenario demo.

**Bảo mật:** Không commit `seed/private`, `reference_private`, `.env`. Người sử dụng/đơn vị triển khai chịu trách nhiệm kiểm soát quyền truy cập các tệp này. Không phát tán ZIP qua kho công khai vì có tên và thông tin liên hệ nhân sự.
