# BÁO CÁO, DASHBOARD VÀ BÀN GIAO KẾ TOÁN

## 1. Ba mức báo cáo

1. **Cá nhân:** nhân viên xem việc/điểm G/A, tỷ lệ tạm tính và khiếu nại của chính mình; không xem thông tin người khác.
2. **Bộ phận:** phụ trách xem nhóm mình phụ trách, số việc theo tuần/tháng, trạng thái, số đang chờ nghiệm thu, tổng điểm từng người, KPI dự kiến, số ngoại lệ.
3. **Toàn công ty:** lãnh đạo/admin xem 5 bộ phận, 21 nhân sự tham chiếu, các xu hướng và chi tiết các bản chốt; có bản báo cáo chính thức theo kỳ.

## 2. Dashboard theo vai trò

| Dashboard | Thẻ số liệu | Bộ lọc | Drill-down |
|---|---|---|---|
| Nhân viên | Việc tuần này, chờ nghiệm thu, quá hạn, điểm đạt đã duyệt, KPI tạm tính | Tuần/tháng/trạng thái | Việc của tôi, khiếu nại |
| Phụ trách | Việc giao/đạt/chưa đạt, chờ duyệt, quá hạn, khối lượng giao theo người, thiếu mục tiêu | Bộ phận được phép, tháng, mã, người | Danh sách việc, phiếu nghiệm thu |
| Lãnh đạo | 5 bộ phận, số người, số kỳ chờ duyệt, A/B/C (chỉ kỳ đủ điều kiện), ngoại lệ, điểm thực hiện | Tháng, bộ phận, vị trí | Phê duyệt, lịch sử kỳ khóa |
| Admin | Tài khoản, dữ liệu catalog, pending approvals, lỗi import/backup | Kỳ, trạng thái, bộ phận | Quản trị hệ thống |

Không xem điểm thô khác chức danh như bảng xếp hạng “nhân viên giỏi nhất công ty” vì mục tiêu T khác nhau và tính chất công việc khác nhau. Có thể dùng KPI tương đối và trạng thái nhiệm vụ để đánh giá quản lý.

## 3. Báo cáo KPI tháng theo bộ phận

**Header:** tên đơn vị (cấu hình), mã báo cáo `KPI-YYYYMM-HC-v01`, bộ phận, kỳ `YYYY-MM`, phiên bản chính sách + danh mục, trạng thái `DRAFT/LOCKED`, người lập/ngày lập, người duyệt/ngày duyệt.

**Danh sách:** STT, Mã nhân viên, Họ tên, Chức danh, Số công việc được giao, Tổng điểm giao G, Tổng điểm đạt A, Điểm tối thiểu T, Tỷ lệ hoàn thành A/T, Điểm cộng, Điểm trừ, KPI cuối, Loại ABC, Ghi chú ngoại lệ, Xác nhận.

**Footer:** Tổng số nhân viên, số mục tiêu chưa duyệt, số việc tồn đọng, số khiếu nại còn mở, số người A/B/C (chỉ khi kỳ đã khóa), mã phiên bản phát hành, hash/timestamp.

- Gói có 2 người: hiển thị điểm từng assignment đã chia, không nhân đôi tại tổng của bộ phận.
- Xem “Chi tiết” xuống bảng công việc từng nhân viên: mã, tên, đơn vị, D, U, Q, share, R, G, A, người nghiệm thu, ngày.
- PDF A4 ngang cho 21 người, bảng lặp đầu cột trên trang mới, không mất cột; nếu nhiều người hơn thì phân trang, subtotal theo bộ phận.
- Excel/XLSX có sheet `Tong_hop`, `Chi_tiet`, `Tham_so_phien_ban`, `Ngoai_le`; CSV UTF-8 BOM để mở tiếng Việt bằng Excel; không đưa DOB/điện thoại/email vào file kế toán theo mặc định.

## 4. Tích hợp với bộ phận Kế toán

MVP: **chỉ xuất kết quả KPI đã được duyệt và khóa**. Kế toán dùng báo cáo để xử lý lương theo quy chế tiền lương riêng. Ứng dụng **không tính tiền trả lương, không tự trừ lương từ KPI**.

Export bao gồm: employee_code, full_name, department_code, position, month, target_points, assigned_points, awarded_points, bonus_kpi_points, penalty_kpi_points, kpi_score, grade, report_version, approved_by, approved_at, report_sha256. CSV có header cột nhất quán (nếu tích hợp kế toán, dùng mã nhân sự làm khóa thay tên).

**Trạng thái file:** `DRAFT_PREVIEW` (watermark, không gửi kế toán) hoặc `OFFICIAL_LOCKED` (mã phát hành, tải từ kỳ khóa). Xuất lại cùng một kỳ phải dùng cùng snapshot; nếu sửa sau khi khóa, tạo phiên bản thay thế và hiển thị bản nào hiện hành.

## 5. Kiểm tra công bố

Người có quyền bấm “Xuất chính thức” khi `LOCKED`. Nút này hiển thị block list nếu thiếu T, còn appeals/exceptions chưa giải quyết, job chưa duyệt, review thiếu, phân bổ nhóm sai. Sau khi xuất lưu thời điểm, người xuất, định dạng, SHA-256 và file hash. Gửi báo cáo qua email tự động chỉ là P2; không lưu địa chỉ email kế toán nếu chưa được cung cấp.
