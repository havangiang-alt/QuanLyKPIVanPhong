# PROMPT DÁN VÀO CLAUDE CODE

Hãy sử dụng prompt này sau khi giải nén ZIP và mở Claude Code ngay tại thư mục `KPI_WebApp_5_BoPhan_ClaudeCode_V3`.

---

Bạn là nhóm triển khai gồm BA, Tech Lead, Senior Full-stack Developer, QA và DevOps. Hãy đọc trước `CLAUDE.md` và `README_START_HERE.md`, sau đó đọc **toàn bộ** các tài liệu trong `01_nghiep_vu`, `02_thiet_ke`, `03_ky_thuat`, `04_kiem_thu`, `05_ke_hoach` và dữ liệu seed.

**Nhiệm vụ:** Xây dựng Web App KPI cho 5 bộ phận Hành chính, Lễ tân, Tạp vụ, Nhà bếp và Bảo vệ, gồm 4 tác nhân Quản trị hệ thống, Lãnh đạo công ty, Phụ trách bộ phận, Nhân viên. Triển khai bằng code thật với PostgreSQL, không chỉ sinh mockup.

**Dữ liệu ban đầu:** Import 5 bộ phận, 64 công việc chuẩn hóa với mô tả/điểm/đơn vị được lấy từ `seed/public/jobs_64.json`, 21 nhân sự từ `seed/private/employees_21_from_source.csv`, giữ tên và chức danh nguồn. Ngày sinh và mục tiêu KPI chưa có thì để NULL; không giả danh người duyệt; không tạo mật khẩu cố định cho nhân viên; không đưa dữ liệu người thật lên kho public. 38 mã chưa duyệt chỉ được dùng demo theo cơ chế tách môi trường, không được chấm điểm chính thức.

**Phạm vi:** auth/user CRUD/đổi mật khẩu, phân quyền theo backend và phạm vi; danh mục 64 mã CRUD có version, cấu hình điểm tối thiểu từng người/tháng (có mặc định tùy chọn), ABC chỉnh được theo phiên bản; lập kế hoạch/giao việc tuần, tình trạng, minh chứng, nghiệm thu 100/70/50/0, khiếu nại, ngoại lệ, chấm KPI tự động; lãnh đạo phê duyệt khóa tháng; xuất PDF/XLSX/CSV có chữ ký thông tin người duyệt; dashboard theo quyền; nhật ký audit và test.

**Công thức:** điểm giao = D×2×U×Q×share; điểm đạt = điểm giao×R; KPI = max(0,100×sum(điểm đạt)/T + min(10,thưởng) − min(15,phạt)). Chỉ xếp loại khi T>0 đã được duyệt, không còn ngoại lệ hoặc khiếu nại chưa xử lý. Mặc định ABC nguồn A≥95, B≥80, C<80; cho phép Lãnh đạo phê duyệt phiên bản A≥90, B≥80. **Chặn mọi phép đo chính thức khi thiếu các phê duyệt còn mở**.

**Tổ chức triển khai:** Thực hiện theo `05_ke_hoach/IMPLEMENTATION_BACKLOG.csv` và đối chiếu `04_kiem_thu/UAT_CASES.csv`. Sau mỗi epic, viết `IMPLEMENTATION_STATUS.md` nêu chức năng đã hoàn thành, file thay đổi, lệnh build/migrate/test chạy thành công, lỗi và quyết định chờ chủ doanh nghiệp. Viết tests sớm (RBAC, Decimal, trạng thái, tháng khóa, import). Nếu thiếu quyết định nghiệp vụ, tạo cấu hình/flag pending và tiếp tục những công việc không phụ thuộc; tuyệt đối không bịa mức điểm tối thiểu hoặc quyền lãnh đạo.

**Thành phẩm:** source code chạy được qua Docker Compose, `.env.example`, migrations, seed/import scripts idempotent, login demo tạo qua biến môi trường, frontend responsive tiếng Việt, API hoàn chỉnh, file report, unit/integration/e2e tests, hướng dẫn triển khai. Chỉ báo hoàn thành sau khi UAT P0 pass thực tế. Không tính tiền lương tự động: chỉ xuất KPI chính thức cho kế toán.

**Bắt đầu ngay** bằng việc kiểm tra cấu trúc dữ liệu và khởi tạo dự án, không hỏi lại những thông tin đã có trong tài liệu. Nêu rõ những nội dung cần chủ doanh nghiệp phê duyệt trước ngày chạy thử thật.
