# HỒ SƠ PHÂN TÍCH – THIẾT KẾ NÂNG CẤP WEBAPP KPI 7 NHÓM
**Bản bàn giao Claude Code v2.0 | 14/12/2026 | Trạng thái: thiết kế để triển khai trên repo có sẵn, chưa kiểm thử trên repo đích.**

## Mục tiêu
NÂNG CẤP WebApp KPI đang phát triển (nhiều khả năng xuất phát từ gói 26 mã Hành chính hoặc 5 nhóm 64 mã) thành nền tảng **7 nhóm**: Hành chính, Nhân sự, Lái xe, Lễ tân, Tạp vụ, Bảo vệ, Nhà bếp. Giữ được tài khoản, công việc, lịch sử điểm và báo cáo cũ; ưu tiên migration an toàn. Không tái tạo app trừ khi audit chứng minh không thể nâng cấp.

## Bắt đầu đúng thứ tự
1. Sao chép toàn bộ thư mục hồ sơ này vào `docs/kpi-7groups-upgrade/` của repository WebApp **hiện có** (không thay thế thư mục gốc).
2. Mở Claude Code **tại root repo WebApp**. Đọc `CLAUDE.md` trong repo nếu có và `00_KHOI_DONG/CLAUDE_CODE_PROMPT.md` trong gói này.
3. Claude phải audit mã thật trước: stack, schema, routes, tests, migrations, permissions, seed, cách tính điểm. Xuất báo cáo GAP + ADR trước khi sửa code.
4. Làm từng phase có migrations/test/build, staging trước production; cập nhật traceability.

## Bộ tài liệu
- `00_KHOI_DONG`: prompt triển khai, quy tắc ưu tiên nguồn, checklist audit, ma trận khác biệt.
- `01_NGHIEP_VU`: BRD/SRS hợp nhất, rulebook điểm & phê duyệt, quy trình của 7 nhóm, ngoại lệ.
- `02_THIET_KE`: menu/screen/fields/actions, RBAC, mô hình dữ liệu, báo cáo và các trạng thái.
- `03_KY_THUAT`: API contract, kiến trúc & bảo mật, đề xuất migration PostgreSQL, OpenAPI ví dụ.
- `04_KIEM_THU`: UAT CSV, công thức tham chiếu Python, unit tests và traceability.
- `05_TRIEN_KHAI`: epic backlog, kế hoạch chuyển đổi/rollback và mục cần quyết định.
- `06_DU_LIEU`: 88 dòng KPI gồm 64 dòng nguồn 5 nhóm + 24 dòng đề xuất NS/LX, luôn đánh dấu DRAFT trừ khi có bằng chứng phê duyệt.
- `07_TAI_LIEU_NGUON`: 6 file gốc hồ sơ 7 nhóm để đối chiếu đầy đủ; không ghi đè chính sách đã duyệt từ chat.

## Phân biệt trạng thái
**AGREED**: đã thống nhất nguyên tắc nghiệp vụ trong chuỗi khảo sát. **PROPOSED**: thiết kế kỹ thuật/UX/API/DB hoặc tham số kiểm chứng. **PENDING**: catalog, hệ số quy mô cụ thể, KPI mục tiêu, tiêu chí theo mã, thẩm quyền cụ thể/rollback. **LEGACY**: quy tắc từ bộ Claude 5 nhóm trước, phải đối chiếu, KHÔNG tự chuyển thành luật mới.

## Lưu ý hạn chế
Không được cung cấp source code hoặc URL repo hiện tại trong yêu cầu này. Do đó **chưa thể đối chiếu schema, API, framework và giao diện đang chạy**; mọi SQL/API trong hồ sơ là hợp đồng tham chiếu, không phải migration đã chạy. Claude Code phải tự đọc code thật trước mọi thay đổi.
