# CLAUDE CODE — CHỈ THỊ XÂY DỰNG ỨNG DỤNG KPI KHỐI VĂN PHÒNG

Đọc `README_START_HERE.md`, sau đó lần lượt 4 tệp `01_nghiep_vu`, ma trận quyền, mô hình DB, API, UAT và backlog. Không bắt đầu bằng mockup đơn lẻ.

## Vai trò và nguyên tắc bắt buộc
- Đóng vai BA + Tech Lead + Full-stack Engineer + QA. Xây Web App responsive, tiếng Việt; một nguồn dữ liệu PostgreSQL; có thể chạy trên máy thử bằng Docker Compose.
- Bảo vệ tính toàn vẹn lịch sử: **không xóa cứng** dữ liệu nhiệm vụ/điểm/điều chỉnh đã phát sinh; catalog, chính sách, mục tiêu phải có phiên bản bất biến khi đã sử dụng.
- **Không cấp quyền dựa vào việc ẩn nút UI.** Mọi API kiểm tra session, vai trò, sở hữu cá nhân và phạm vi bộ phận tại server. Phụ trách chỉ đọc/sửa dữ liệu thuộc bộ phận được phân công; có thể xem *danh mục chung* tất cả nhóm.
- Một nhân viên chỉ đọc việc/kết quả/KPI/khiếu nại của mình. Lãnh đạo đọc xuyên bộ phận, duyệt ngoại lệ và KPI tháng; admin toàn quyền kỹ thuật nhưng mọi ghi nhạy cảm phải audit.
- **Phải dùng dữ liệu thật đã cung cấp:** seed 5 bộ phận, 64 công việc và 21 hồ sơ nhân sự. Không tự điền ngày sinh, KPI tối thiểu, quyền lãnh đạo, trạng thái duyệt hay ngày hiệu lực còn thiếu.
- **38 mã chưa được phê duyệt trong nguồn**: hiển thị với nhãn “Dự thảo/Chờ duyệt”, không được đưa vào chấm chính thức cho đến khi người có quyền phê duyệt. Hỗ trợ demo bằng không gian SANDBOX tách dữ liệu, có nhãn DEMO.
- KPI tháng chưa có `target>0` được duyệt, còn khiếu nại/ngoại lệ mở, nhiệm vụ đang chờ nghiệm thu hoặc bản cấu hình chưa được duyệt thì chặn phát hành chính thức, nêu lý do cụ thể.
- Bảo mật thông tin cá nhân: seed/private KHÔNG COMMIT GIT; log không hiển thị mật khẩu/token/số điện thoại đầy đủ; file bằng chứng phân quyền riêng.

## Stack đề xuất (có thể thay khi giải trình, không được làm mất yêu cầu)
Next.js App Router + TypeScript + PostgreSQL + Prisma (hoặc Drizzle) + Zod + shadcn/ui + Tailwind; auth cookie HttpOnly Secure SameSite, Argon2id, lưu tệp riêng / S3 compatible; PDF report phía server; Docker Compose cho app/db. Test Vitest cho công thức + Playwright E2E. Nếu chọn lib công nghệ khác, ghi ADR và chạy lại kiểm thử nghiệp vụ tương đương.

## Quy trình thực thi bắt buộc
1. **Đọc và liệt kê mọi điểm chưa chốt**, chia thành (a) cần quyết định chủ doanh nghiệp trước khi vận hành, (b) mặc định kỹ thuật có thể cấu hình. Không thay đổi quy chế nguồn ngầm.
2. Khởi tạo dự án, lint/format/tsconfig, Docker Compose, biến môi trường mẫu, migration DB, RBAC/tables/versions, importer idempotent; chạy seed validator: phải đúng 64 mã, 5 nhóm, 21 nhân sự.
3. Auth và quản trị user/nhân sự/nhóm/phụ trách bộ phận; reset mật khẩu; phân quyền theo API; test IDOR (nhân viên A không thấy B).
4. Catalog CRUD + mềm xóa + versioning; cấu hình điểm/kỳ/ngưỡng ABC/điểm mục tiêu người-tháng; phê duyệt cấu hình và lưu phiên bản.
5. Giao việc hàng tuần theo bộ phận, chọn mã từ danh mục có hiệu lực, chọn số đơn vị/hệ số/quy mô, một hoặc nhiều người; ghi lại snapshot điểm và tiêu chuẩn; xử lý công việc xuyên tháng rõ ràng.
6. Nhân viên tiếp nhận, cập nhật 7 trạng thái hợp lệ, nộp minh chứng, đề xuất nghiệm thu; phụ trách duyệt 100/70/50/0 hoặc yêu cầu bổ sung; khiếu nại/xử lý ngoại lệ; audit.
7. Chốt tháng: tính bản nháp → phụ trách đề xuất → lãnh đạo duyệt/điều chỉnh có lý do → khóa snapshot → xuất bảng KPI cho kế toán (PDF, XLSX, CSV). Không tính tiền lương nếu chưa có chính sách riêng.
8. Dashboard tách theo quyền, thông báo, lịch sử, backup, CI/test, seed/demo, tài liệu triển khai + tài khoản thử do môi trường tự tạo an toàn.

## Quy tắc “Done”
- Không báo một chức năng “xong” nếu mới có màn hình/endpoint stub; luôn chứng minh bằng test, migration, API thực và ảnh giao diện nếu phù hợp.
- Tất cả các UAT `P0` phải PASS; file import 64/21 đi qua; không lỗi quyền API; điểm tính bằng Decimal và khớp bộ tính đối chiếu; PDF/XLSX/CSV báo cáo có trường kỳ, người duyệt, mã bản phát hành.
- Mỗi giai đoạn xuất `IMPLEMENTATION_STATUS.md`: danh sách file, thay đổi DB, kết quả lệnh/test, chưa làm và blocker. Có thể tiếp tục tự động qua các mục không phụ thuộc quyết định; không tự quyết định điểm KPI và quyền lãnh đạo.
- Lưu lại dữ liệu phát sinh giữa các lần chạy; không reset/xóa database có dữ liệu thật khi chưa có quy trình sao lưu và được phép.

**Bắt đầu**: làm Giai đoạn 1–2 bằng code thật, đọc `05_ke_hoach/IMPLEMENTATION_BACKLOG.csv` theo P0/P1. Không hỏi lại những yêu cầu đã có đáp án trong tài liệu; chỉ đề nghị người dùng chốt các `BLOCKING_DECISION` được đánh dấu.
