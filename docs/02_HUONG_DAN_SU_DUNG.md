# Hướng dẫn sử dụng

## Đăng nhập

- **Bản chính thức:** quản trị tạo tài khoản rồi gửi riêng cho từng người một liên kết dùng một lần. Người dùng tự đặt mật khẩu.
- **Bản demo:** mật khẩu chung là giá trị `DEMO_PASSWORD` trong tệp `.env`.

| Tài khoản demo | Vai trò |
|---|---|
| `admin.demo` | Quản trị hệ thống |
| `lanhdao.demo` | Lãnh đạo công ty |
| `phutrach.hc`, `phutrach.lt` (Lễ tân và Tạp vụ), `phutrach.bep`, `phutrach.bv` | Phụ trách bộ phận |
| `nhanvien.hc1`–`hc3`, `nhanvien.lt1`–`lt2`, `nhanvien.tv1`–`tv4`, `nhanvien.bep1`–`bep7`, `nhanvien.bv1`–`bv5` | Nhân viên |

## Chuẩn bị trước khi chạy chính thức

Mở **Điều kiện vận hành**. Các mục "Bắt buộc" phải xong trước khi khóa KPI tháng đầu tiên:

1. Quản trị tạo tài khoản lãnh đạo và phụ trách 5 bộ phận.
2. Lãnh đạo duyệt chính sách KPI tại **Cấu hình KPI** (mặc định theo quy chế nguồn: A từ 95, B từ 80).
3. Chọn và duyệt tháng bắt đầu chạy thử, nguyên tắc ghi điểm cho việc nằm giữa hai tháng.
4. Phụ trách nhập, lãnh đạo duyệt điểm KPI tối thiểu từng người, từng tháng tại **Điểm KPI tối thiểu**.
5. Lãnh đạo xem và duyệt 38 mã công việc đang dự thảo tại **Danh mục công việc**. Mã chưa duyệt không giao được.

## Phụ trách bộ phận

**Hằng tuần**
1. **Kế hoạch tuần** → chọn tuần → thêm việc, hoặc sao chép tuần trước, hoặc thêm từ **Việc định kỳ**. Điểm dự kiến hiện ngay khi nhập.
2. Kiểm tra rồi bấm **Công bố kế hoạch**. Nhân viên chỉ thấy việc sau khi công bố.
3. Việc phát sinh: nhập **Lý do giao đột xuất**, việc được giao ngay.
4. **Chờ nghiệm thu** → chọn 100, 70, 50 hoặc 0%, hoặc **Trả lại bổ sung**. Dưới 100% phải có nhận xét.

**Cuối tháng**
1. Giải trình khiếu nại, đề nghị ngoại lệ hoặc điểm cộng/trừ nếu có căn cứ.
2. **Bảng KPI bộ phận** → **Lập bảng KPI tháng** → xử lý các điều kiện còn thiếu → **Trình phê duyệt**.

## Nhân viên

1. **Việc của tôi** → mở việc → **Đã nhận việc** → **Bắt đầu thực hiện**.
2. Cập nhật tiến độ, tải minh chứng (PDF, JPG, PNG, DOCX, XLSX, tối đa 10 MB mỗi tệp).
3. **Đề nghị hoàn thành**. Điểm chỉ được tính sau khi phụ trách nghiệm thu.
4. Không đồng ý với kết quả: **Khiếu nại kết quả**. Nếu chưa đồng ý với giải trình, chọn **Chuyển lãnh đạo**.
5. **KPI của tôi** cho biết cách tính và kết quả là tạm tính hay chính thức.

## Lãnh đạo công ty

1. **Tổng quan** liệt kê các việc đang chờ quyết định.
2. **Phê duyệt và khóa** → mở từng bộ phận → kiểm tra → **Phê duyệt và khóa** hoặc **Trả lại**.
3. Sau khi khóa, xuất PDF, Excel, CSV hoặc in để gửi Kế toán.
4. Cần sửa tháng đã khóa: **Lập bản hiệu chỉnh**, ghi lý do. Phần mềm tạo phiên bản mới và giữ nguyên bản cũ. Bản cũ vẫn có hiệu lực cho tới khi bản mới được khóa.

## Cách tính

- Điểm giao = độ phức tạp × 2 × số lượng × hệ số quy mô × tỷ phần
- Điểm đạt = điểm giao × mức nghiệm thu
- KPI tháng = điểm đạt ÷ điểm tối thiểu × 100 + điểm cộng (tối đa 10) − điểm trừ (tối đa 15)

Ví dụ: việc độ phức tạp 4, số lượng 1, quy mô 1,5 được giao 12 điểm. Nghiệm thu 70% thì đạt 8,4 điểm.

Phần mềm không tính tiền lương, tiền thưởng.
