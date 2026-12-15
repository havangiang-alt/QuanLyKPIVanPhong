# ADR 0001: Lựa chọn công nghệ

Ngày 14/12/2026. Trạng thái: đang áp dụng.

Giữ đúng hướng trong CLAUDE.md: Next.js App Router, TypeScript, PostgreSQL 16, Zod, Tailwind, shadcn/ui, Argon2id, Docker Compose, Vitest, Playwright. Các lựa chọn bổ sung:

| Vấn đề | Chọn | Lý do |
|---|---|---|
| ORM | Drizzle thay vì Prisma | Cần viết rõ partial unique index, CHECK, trigger chặn sửa bản ghi bất biến và khóa theo kỳ. Migration là SQL thuần, dễ kiểm tra |
| Số học | decimal.js, cột `numeric` | Không dùng số thực dấu phẩy động cho điểm. Đã đối chiếu 400 tổ hợp với `REFERENCE_CALCULATOR.py` |
| Phiên đăng nhập | Phiên lưu trong CSDL, cookie HttpOnly | Khóa tài khoản hoặc đổi quyền có hiệu lực ngay |
| PDF | pdfmake phía máy chủ | Không cần trình duyệt trong image, có phông tiếng Việt đi kèm |
| Excel | exceljs để ghi, bộ đọc XLSX riêng trên jszip để nhập | Bộ đọc chỉ cần giá trị ô, giữ nguyên chữ và giới hạn kích thước tệp |
| Tệp minh chứng | Thư mục/volume riêng, tải qua API có kiểm tra quyền | Đủ cho một máy chủ. Khi cần nhiều máy chủ, thay phần đọc/ghi trong `execution.ts` và `reports.ts` bằng S3 |
| Tải dữ liệu giao diện | SWR gọi REST API | Giao diện và tích hợp sau này dùng chung một lớp phân quyền |
| Chính thức và demo | Hai CSDL, hai tiến trình | Không có đường nào để dữ liệu demo lẫn vào báo cáo chính thức |

Phân quyền nằm ở từng service phía máy chủ. Menu và thông báo "không có quyền" trên giao diện chỉ để tiện dùng.
