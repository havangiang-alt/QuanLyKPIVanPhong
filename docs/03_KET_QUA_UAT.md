# Kết quả UAT

Chạy ngày 14/12/2026, đối chiếu `04_kiem_thu/UAT_CASES.csv` (giữ nguyên tệp gốc). **88/89 ca đạt, gồm 73/73 ca P0.** 1 ca chưa làm thuộc mức P2.

Đây là kết quả kiểm thử kỹ thuật do đội phát triển thực hiện trên dữ liệu giả lập. Người dùng của công ty chưa nghiệm thu.

- `kpi.test.ts`, `rules.test.ts`: `tests/unit`
- `access.test.ts`, `flow.test.ts`: `tests/integration`, gọi API thật với PostgreSQL
- `01-full-flow.spec.ts`, `02-access-ui.spec.ts`: `tests/e2e`, thao tác trên trình duyệt

| Mã | Mức | Nội dung | Kết quả | Căn cứ |
|---|---|---|---|---|
| UAT-FR-001 | P0 | Đăng nhập/đăng xuất và phiên làm việc | Đạt | access.test.ts, 02-access-ui.spec.ts |
| UAT-FR-002 | P0 | Admin thêm, sửa, khóa/mở user, kích hoạt và đặt lại mật khẩu | Đạt | access.test.ts, 02-access-ui.spec.ts |
| UAT-FR-003 | P0 | Người dùng tự đổi mật khẩu | Đạt | access.test.ts |
| UAT-FR-004 | P0 | Admin quản lý nhân sự: mã, họ tên, ngày sinh, điện thoại, email, chức danh, bộ phận, tình trạng | Đạt | access.test.ts |
| UAT-FR-005 | P0 | Quản lý 5 bộ phận, vị trí (Bếp chính/Phụ bếp) | Đạt | access.test.ts |
| UAT-FR-006 | P0 | Gắn vai trò và phân quyền theo nhiều bộ phận | Đạt | access.test.ts, 02-access-ui.spec.ts |
| UAT-FR-007 | P0 | Mọi API kiểm tra quyền ở server | Đạt | access.test.ts |
| UAT-FR-008 | P1 | Tìm kiếm, lọc, nhập/xuất hồ sơ nhân sự | Đạt | access.test.ts |
| UAT-FR-009 | P1 | Nhật ký thao tác tài khoản/cấp quyền | Đạt | access.test.ts |
| UAT-FR-010 | P0 | Quản lý danh mục 64 mã theo 5 nhóm/12 nhóm con nếu có | Đạt | access.test.ts |
| UAT-FR-011 | P0 | Thêm, sửa, ngừng sử dụng công việc; không xóa cứng mã đã dùng | Đạt | access.test.ts |
| UAT-FR-012 | P0 | Chỉnh độ phức tạp 1–5, điểm quy đổi, hệ số quy mô | Đạt | flow.test.ts |
| UAT-FR-013 | P0 | Phê duyệt phiên bản danh mục trước khi dùng chấm chính thức | Đạt | flow.test.ts |
| UAT-FR-014 | P0 | Định nghĩa mức KPI tối thiểu mặc định theo bộ phận/vị trí (có thể trống) | Đạt | access.test.ts |
| UAT-FR-015 | P0 | Ghi đè mục tiêu theo từng nhân viên/kỳ tháng và phê duyệt | Đạt | access.test.ts |
| UAT-FR-016 | P0 | Chỉnh ngưỡng ABC theo phiên bản có ngày hiệu lực | Đạt | flow.test.ts |
| UAT-FR-017 | P0 | Kiểm tra tính liên tục/không chồng lấn khoảng điểm | Đạt | kpi.test.ts |
| UAT-FR-018 | P0 | Cấu hình nghiệm thu 0/50/70/100 và hệ số quy mô 1/1,5/2 | Đạt | flow.test.ts |
| UAT-FR-019 | P1 | Xem lịch sử các phiên bản, so sánh cấu hình | Đạt | flow.test.ts (điểm cũ giữ nguyên); phần so sánh phiên bản: đã mở và xem trên giao diện, chưa có kiểm thử riêng |
| UAT-FR-020 | P1 | Import bổ sung từ Excel chuẩn hóa, mapping cột và báo lỗi | Đạt | access.test.ts |
| UAT-FR-021 | P0 | Phụ trách bộ phận tạo kế hoạch tuần ISO (thứ Hai–Chủ nhật) | Đạt | flow.test.ts |
| UAT-FR-022 | P0 | Chọn việc từ danh mục đúng bộ phận và có hiệu lực | Đạt | flow.test.ts |
| UAT-FR-023 | P0 | Nhập mô tả, kết quả, tiêu chí, kỳ ghi nhận, ngày đến hạn, số đơn vị và quy mô | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-024 | P0 | Phân công 1 hoặc nhiều nhân viên, điểm chia công bằng | Đạt | flow.test.ts |
| UAT-FR-025 | P0 | Tạo việc định kỳ từ mẫu tuần/ca, kiểm soát trùng | Đạt | flow.test.ts |
| UAT-FR-026 | P0 | Nhân viên xem danh sách việc cá nhân theo tuần/tháng | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-027 | P0 | Cập nhật tiến độ và trạng thái có quy tắc | Đạt | flow.test.ts, rules.test.ts |
| UAT-FR-028 | P0 | Theo dõi việc quá hạn, chờ xử lý, tạm dừng | Đạt | flow.test.ts |
| UAT-FR-029 | P1 | Sao chép kế hoạch từ tuần trước, chỉnh trước khi giao | Đạt | flow.test.ts |
| UAT-FR-030 | P1 | Giao việc đột xuất ngoài kế hoạch với lý do | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-031 | P0 | Upload minh chứng (tùy việc), ghi nhận nộp kết quả | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-032 | P0 | Nhân viên đề nghị hoàn thành từng nhiệm vụ | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-033 | P0 | Phụ trách nghiệm thu 0/50/70/100 + nhận xét | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-034 | P0 | Từ chối/yêu cầu bổ sung với lý do | Đạt | flow.test.ts |
| UAT-FR-035 | P0 | Nhân viên khiếu nại điểm nhiệm vụ hoặc điểm KPI tháng | Đạt | flow.test.ts, 02-access-ui.spec.ts |
| UAT-FR-036 | P0 | Phụ trách phản hồi/giải trình; lãnh đạo quyết định trường hợp tranh chấp | Đạt | flow.test.ts, 02-access-ui.spec.ts |
| UAT-FR-037 | P0 | Ngoại lệ: thiếu việc khách quan, nghỉ hợp lệ, lỗi hệ thống, đổi lịch, v.v. | Đạt | flow.test.ts |
| UAT-FR-038 | P1 | Nhận xét, checklist, nhật ký tiến độ và lịch sử bằng chứng | Đạt | flow.test.ts (lịch sử); dòng thời gian trên màn hình: đã mở và xem trên giao diện, chưa có kiểm thử riêng |
| UAT-FR-039 | P0 | Tính điểm từng lượt theo D×2×U×Q×share×R | Đạt | kpi.test.ts |
| UAT-FR-040 | P0 | Cộng điểm theo người và kỳ tháng được chốt | Đạt | flow.test.ts |
| UAT-FR-041 | P0 | Tính KPI tháng theo mục tiêu T được duyệt + điều chỉnh | Đạt | kpi.test.ts, flow.test.ts |
| UAT-FR-042 | P0 | Tính loại ABC theo phiên bản ngưỡng có hiệu lực trong kỳ | Đạt | flow.test.ts |
| UAT-FR-043 | P0 | Phụ trách bộ phận lập và gửi bảng tổng hợp KPI tháng | Đạt | 01-full-flow.spec.ts |
| UAT-FR-044 | P0 | Lãnh đạo duyệt, yêu cầu sửa, khóa kết quả tháng | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-045 | P0 | Xuất PDF in, Excel và CSV gửi Kế toán chỉ sau phê duyệt | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-FR-046 | P0 | Dashboard cá nhân, phòng ban, toàn công ty tùy quyền | Đạt | flow.test.ts, 02-access-ui.spec.ts |
| UAT-FR-047 | P0 | Lưu lịch sử công việc/điểm, lọc tuần/tháng/năm | Đạt | flow.test.ts |
| UAT-FR-048 | P0 | Cấm phát hành khi thiếu mục tiêu/ngoại lệ/khiếu nại hoặc chưa nghiệm thu theo kỳ | Đạt | flow.test.ts |
| UAT-FR-049 | P1 | Thông báo nhận việc, gần hạn, cần duyệt, kết quả, khiếu nại | Đạt | flow.test.ts |
| UAT-FR-050 | P1 | Export báo cáo theo phòng, so sánh nhóm vị trí, lịch sử KPI | Đạt | flow.test.ts (xuất 6 báo cáo, 3 định dạng); ghi chú không so sánh điểm thô: đã mở và xem trên giao diện, chưa có kiểm thử riêng |
| UAT-FR-051 | P1 | Nhật ký thay đổi có bản trước/bản sau | Đạt | access.test.ts |
| UAT-FR-052 | P1 | Sao lưu/khôi phục và kiểm tra trạng thái hệ thống | Đạt | Chạy tay trên Docker: sao lưu, khôi phục, đưa vào sử dụng |
| UAT-FR-053 | P1 | Hủy/kết thúc nhiệm vụ hoặc khóa tài khoản không xóa lịch sử | Đạt | flow.test.ts, access.test.ts |
| UAT-FR-054 | P1 | Tính KPI tháng thử riêng với bản chính thức | Đạt | flow.test.ts |
| UAT-FR-055 | P2 | Nâng cấp tích hợp email/SSO hoặc hệ thống kế toán | Chưa làm | Ưu tiên P2: cần phê duyệt riêng và API của bên thứ ba |
| UAT-INF-01 | P0 | docker compose up và gọi healthcheck | Đạt | Chạy tay: docker compose up, 3 dịch vụ healthy |
| UAT-INF-02 | P0 | Chạy seed hai lần | Đạt | access.test.ts; chạy lại trên CSDL chính thức |
| UAT-SEC-01 | P0 | A thay ID B trong GET task/review/evidence | Đạt | access.test.ts |
| UAT-SEC-02 | P0 | Đọc KPI nhân viên BV, đọc catalog BV | Đạt | access.test.ts, 02-access-ui.spec.ts |
| UAT-SEC-03 | P0 | Gọi thẳng API duyệt bằng POST | Đạt | access.test.ts, 01-full-flow.spec.ts |
| UAT-SEC-04 | P0 | Mở signed URL hay GET /evidence/{id} | Đạt | flow.test.ts |
| UAT-SEC-05 | P0 | Vô hiệu user | Đạt | access.test.ts, 02-access-ui.spec.ts |
| UAT-SEC-06 | P0 | Import 21 hồ sơ | Đạt | access.test.ts |
| UAT-CAT-01 | P0 | Tạo nhiệm vụ tính KPI chính thức LET.07 | Đạt | flow.test.ts |
| UAT-CAT-02 | P0 | Phê duyệt phiên bản LET.07 rồi giao việc kỳ hợp lệ | Đạt | flow.test.ts |
| UAT-CAT-03 | P0 | Đổi D=4→3 ở danh mục | Đạt | flow.test.ts |
| UAT-KPI-01 | P0 | Nghiệm thu R70% | Đạt | flow.test.ts |
| UAT-KPI-02 | P0 | Nghiệm thu người 1=100%, người 2=70% | Đạt | flow.test.ts |
| UAT-KPI-03 | P0 | Lập bảng tổng hợp | Đạt | kpi.test.ts |
| UAT-KPI-04 | P0 | Kiểm tra điểm 79.99/80/89.99/90/108 | Đạt | kpi.test.ts |
| UAT-KPI-05 | P0 | Tính KPI tháng | Đạt | flow.test.ts |
| UAT-KPI-06 | P0 | Đề xuất khóa KPI | Đạt | flow.test.ts |
| UAT-KPI-07 | P0 | Tính thử KPI | Đạt | kpi.test.ts |
| UAT-KPI-08 | P0 | Giao việc/duyệt | Đạt | flow.test.ts |
| UAT-KPI-09 | P0 | Giao LET.01 1 ca | Đạt | kpi.test.ts (VD-02: điểm theo số ca). Phần mềm không có trường số khách nên không nhân theo khách |
| UAT-KPI-10 | P0 | Nhấn approve lần 2 cùng Idempotency-Key | Đạt | flow.test.ts |
| UAT-KPI-11 | P0 | Đặt share 60% và 60% | Đạt | flow.test.ts |
| UAT-WEEK-01 | P0 | Giao việc cho user ngoài department_scope | Đạt | flow.test.ts |
| UAT-WEEK-02 | P0 | Publish kế hoạch | Đạt | flow.test.ts |
| UAT-REV-01 | P0 | Gửi đề nghị hoàn thành | Đạt | flow.test.ts |
| UAT-REV-02 | P0 | Gửi khiếu nại | Đạt | flow.test.ts |
| UAT-REV-03 | P0 | Duyệt và khóa kỳ | Đạt | flow.test.ts |
| UAT-REP-01 | P0 | Approve-lock | Đạt | flow.test.ts |
| UAT-REP-02 | P0 | Approve-lock, xuất PDF và XLSX | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-REP-03 | P0 | Mở export chính thức cho kế toán | Đạt | flow.test.ts, 01-full-flow.spec.ts |
| UAT-REP-04 | P0 | Phê duyệt hiệu chỉnh ngoại lệ sau khóa | Đạt | flow.test.ts |
| UAT-REP-05 | P0 | Xem kỳ cũ đã khóa | Đạt | flow.test.ts |
| UAT-OPS-01 | P1 | Backup DB + file và restore | Đạt | Chạy tay trên Docker: sao lưu, khôi phục, đưa vào sử dụng |
| UAT-OPS-02 | P1 | Run lint/test/build/e2e | Đạt | lint, typecheck, test, build, e2e đều đạt |
