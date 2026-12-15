# KIẾN TRÚC, BẢO MẬT VÀ TRIỂN KHAI

## 1. Công nghệ đề xuất
- **Web:** Next.js App Router + TypeScript, React, Tailwind/shadcn/ui; server-side RBAC và client UI theo vai trò.
- **API/Backend:** route handlers hoặc NestJS trong cùng monorepo (MVP nên dùng một backend thống nhất); Zod DTO validation; `Decimal`/numeric cho điểm; date-fns cho tuần ISO và timezone VN.
- **DB:** PostgreSQL 16+, Prisma/Drizzle migrations; transaction cho phân bổ gói/duyệt tháng; index theo department, employee, week, month, status.
- **Storage:** S3-compatible private bucket hoặc thư mục private trên máy chủ có kiểm soát; file tải qua backend kiểm quyền + signed URL thời hạn ngắn; PDF và XLSX tạo server.
- **Infra:** Docker Compose app/postgres (và minio tùy chọn), reverse proxy/TLS; CI lint/build/test/migrations.

## 2. Sơ đồ triển khai
```mermaid
flowchart LR
 B[Browser responsive] -->|HTTPS| N[Reverse proxy / TLS]
 N --> W[Next.js / API server]
 W -->|TLS or private network| P[(PostgreSQL)]
 W --> S[(Private file storage)]
 W --> L[(Audit logs)]
 W --> E[PDF / Excel / CSV]
```

## 3. Auth và quyền
- Mật khẩu băm **Argon2id**, không lưu/hiển thị mật khẩu plain text; mật khẩu ban đầu cấp qua link kích hoạt có hạn hoặc quy trình reset một lần (không mặc định `123456`).
- Cookie session `HttpOnly`, `Secure`, `SameSite=Lax/Strict` theo mô hình, hạn session hợp lý, CSRF protection với thao tác thay đổi nếu cần, rotate tokens và hủy session sau đổi mật khẩu; rate-limit login/reset.
- Tất cả endpoints dùng kiểm tra `role` + `department_scope` + quyền sở hữu. Quản trị full quyền nhưng **audit không tắt** và thao tác phê duyệt thay người phải có lý do/đánh dấu “thực hiện bởi quản trị”.
- Dữ liệu nhân sự: chỉ người có quyền xem; đánh giá KPI không công khai cho đồng nghiệp; số điện thoại/email chỉ hiển thị cho vai trò có nhiệm vụ quản lý; ngày sinh không được xuất trong báo cáo kế toán nếu không cần.
- File upload: tối đa mặc định đề xuất 10MB (cấu hình), danh sách MIME được phép (PDF/JPG/PNG/DOCX/XLSX), xác thực loại thực, quét malware khi có engine; random object key, chặn thực thi, whitelist extension, giới hạn tổng dung lượng.

## 4. Các vấn đề về an toàn tính điểm
- **Snapshot** D, B, Q, U, share, R, T, threshold, policy vào task/report đúng thời điểm; không join catalog mới để tính lại điểm cũ.
- `Decimal`/numeric trong backend/database; chuyển string trong API tránh lỗi float; rounding chỉ ở UI hoặc khi xuất báo cáo theo quy tắc 2 chữ số sau dấu phẩy, lưu số gốc chính xác.
- Giao dịch duyệt: lock `department+month`, kiểm tra khiếu nại/ngoại lệ, tránh nửa kỳ khóa/ nửa kỳ chưa khóa; report có hash SHA-256.
- Idempotency-Key cho bulk import, gửi nhiệm vụ và phát hành báo cáo, ngăn click đúp tạo trùng.
- Có bản nháp KPI riêng; report chính thức không thể xuất nếu chưa có approval của lãnh đạo.

## 5. Bảo vệ dữ liệu và hậu kiểm
- Dữ liệu nhạy cảm (địa chỉ liên hệ, hồ sơ cá nhân, bằng chứng) có retention theo quy chế nội bộ. Không đưa `seed/private` và `reference_private` vào repo public; mã nguồn không commit `.env`.
- Backup DB tự động và lưu ngoài máy chủ, file storage backup, diễn tập restore; logging có `request_id`, user, action, entity ID, before-after đã che bí mật.
- Không log password/hash, phiên đăng nhập, file signed URL, toàn bộ dữ liệu cá nhân; có khả năng truy xuất audit sau 2 tháng và khi khiếu nại.
- Chạy nội bộ ở tên miền có HTTPS; nguyên tắc least privilege DB, tách quyền migration khỏi quyền app; healthcheck/readiness endpoint; giám sát lỗi và dung lượng lưu file.

## 6. Phiên bản cấu hình
- **Config DRAFT** → người quản lý soạn → **PROPOSED** → lãnh đạo **APPROVED**. Chỉ bật từ `effective_month` và trước khi kỳ bị khóa.
- Mục tiêu T được nhập từng người; bộ phận/vị trí chỉ làm giá trị gợi ý. Chỉnh T trong kỳ phải được lãnh đạo duyệt, lưu before-after; kỳ khóa tạo bản thay thế thay vì cập nhật ngược.
- Nếu chưa chốt 38 công việc/danh sách quản lý/điểm T, phải cho dùng môi trường **DEMO** nhưng banner “Dữ liệu dự thảo, không dùng tính lương”.

## 7. Tiêu chuẩn tối thiểu cho build/deploy
- `.env.example` có DB URL/storage/session secret/APP_URL; không chứa secret thật.
- `docker compose up -d` chạy được DB/app; `db:migrate`, `db:seed` chạy lặp không trùng; `test:unit`, `test:integration`, `test:e2e`, `build` phải pass.
- Giấy phép/thư viện được kiểm tra, có hướng dẫn reset dữ liệu **DEMO** không đụng dữ liệu người thật, có tài khoản sandbox cấp bởi CLI sử dụng secret qua biến môi trường.
- Cảnh báo bản build thiếu email SMTP, S3 hoặc scan malware: vẫn phải hoạt động các luồng cốt lõi với hệ thống thông báo nội bộ và local private storage trong dev, nhưng không giả là đã tích hợp đầy đủ.
