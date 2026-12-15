# QUYẾT ĐỊNH ĐÃ CÓ, GIẢ ĐỊNH THIẾT KẾ VÀ ĐIỂM PHẢI DUYỆT

| Mã | Trạng thái | Nội dung | Hệ quả cho Claude |
|---|---|---|---|
| D-01 | ĐÃ XÁC NHẬN | Phạm vi 5 bộ phận và 21 người nguồn (3/2/4/7/5) | Seed đúng 5/21, không tự tạo người bổ sung |
| D-02 | ĐÃ XÁC NHẬN | Phụ trách giao việc tuần; nhân viên gửi kết quả; phụ trách nghiệm thu; lãnh đạo duyệt cuối tháng; báo cáo kế toán | Xây luồng 4 vai trò; không tự duyệt KPI |
| D-03 | ĐÃ XÁC NHẬN | Cho người quản lý tự điền mục tiêu điểm KPI tối thiểu theo người trong 2 tháng thử | T bắt đầu trống, yêu cầu duyệt |
| D-04 | ĐÃ XÁC NHẬN | Nhân viên chỉ thấy việc/điểm cá nhân; Phụ trách xem toàn bộ danh mục, việc của nhân viên trong bộ phận được phân quyền | Backend RBAC+scope bắt buộc |
| D-05 | ĐÃ XÁC NHẬN | Điều chỉnh khung ABC được; ví dụ 90/80; quy chế nguồn 95/80 | Thiết lập mặc định 95/80, hỗ trợ duyệt phiên bản 90/80 |
| D-06 | ĐÃ XÁC NHẬN | Nguyên tắc A: ưu tiên Excel phân công mới; HC chỉ tổng hợp công/chi phí, phối hợp kiểm kê; LT đặt xe, HC điều phối | Không chuyển trách nhiệm tùy tiện |
| D-07 | DỮ KIỆN NGUỒN | Danh mục 64 công việc; 26 kế thừa, 38 đang chờ phê duyệt mức khác nhau | Import đủ 64, **không mặc định 64 được chấm chính thức** |
| D-08 | DỮ KIỆN NGUỒN | Bếp chính 2, phụ bếp 5; ngày sinh không có trong nguồn | Giữ job_title, DOB NULL |
| D-09 | ĐỀ XUẤT THIẾT KẾ | Mặc định target bộ phận/vị trí, override theo nhân viên-tháng; có phê duyệt snapshot | Làm cấu hình, không tự sinh T|
| D-10 | ĐỀ XUẤT THIẾT KẾ | Thay xóa cứng user/công việc đã dùng bằng vô hiệu hóa/archiving | Giữ audit và KPI lịch sử |
| D-11 | ĐỀ XUẤT THIẾT KẾ | Cùng gói chia đều 1/N, cho phép tỷ phần tùy chỉnh có duyệt | Giữ điều kiện tổng phân bổ bằng 100% |
| D-12 | ĐỀ XUẤT THIẾT KẾ | Tách upload private storage, không public; demo người thật chưa có account | Bảo mật và không giả mật khẩu |
| **BLOCK-01** | **CHỜ PHÊ DUYỆT** | Tên/độ khó/đơn vị của 38 mã chưa chốt chính thức | Không dùng chính thức trước lãnh đạo duyệt |
| **BLOCK-02** | **CHỜ CẤU HÌNH** | 21 điểm KPI tối thiểu từng tháng | Không xếp loại khi T chưa duyệt |
| **BLOCK-03** | **CHỜ PHÂN QUYỀN** | Ai là phụ trách 5 bộ phận, ai là lãnh đạo ký duyệt | Không đoán chức danh từ tên nguồn |
| **BLOCK-04** | **CHỜ CHỌN** | Thời điểm bắt đầu kỳ chạy thử 2 tháng | Cấu hình `pilot_start_month` bắt buộc trước khi phát hành |
| **BLOCK-05** | **CHỜ CHỐT** | Danh sách lỗi/vi phạm nghiêm trọng có làm thay đổi xếp loại A không? | Không tự bịa điều kiện ngoại lệ này |
| **BLOCK-06** | **CHỜ CHỐT** | Tuần giao nhau qua tháng: nguyên tắc đề xuất ghi điểm tháng có ngày kết thúc tuần | Cho cấu hình lựa chọn, hiển thị rõ; trước khi phê duyệt kỳ đầu phải chốt |
| **BLOCK-07** | **CHỜ CHỐT** | Thời hạn nộp/giải quyết khiếu nại và mở lại kỳ | Cho cấu hình SLA, không hardcode theo suy đoán |
| **BLOCK-08** | **CHỜ CHỐT** | Mỗi công việc nhóm có được tùy chia tỷ phần khác chia đều không | Mặc định chia đều như nguồn, tính năng chia tỷ phần để tắt đến khi duyệt |
| **BLOCK-09** | **CHỜ CHỐT** | Mức độ phân quyền xem điểm cá nhân của kế toán | Giai đoạn 1 chỉ xuất file được duyệt, chưa cấp tài khoản Kế toán |
| **BLOCK-10** | **CHỜ CHỐT** | Có tự động tính tiền thưởng/lương hay không | Giai đoạn 1 không tính tiền, chỉ xuất KPI để Kế toán xử lý theo quy định riêng |

**Yêu cầu về triển khai:** Các `BLOCK-*` có thể xuất hiện trong trang “Thiết lập trước vận hành”. Ứng dụng vẫn chạy demo được với trạng thái draft, nhưng **không thể phát hành báo cáo chính thức giả mạo sự phê duyệt**.
