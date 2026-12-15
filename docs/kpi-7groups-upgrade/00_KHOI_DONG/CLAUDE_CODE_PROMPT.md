# PROMPT DÁN VÀO CLAUDE CODE (đang đứng tại root WebApp hiện tại)

Bạn là BA Lead + Solution Architect + Full-stack Lead + DBA + QA Lead. Nhiệm vụ là **CẬP NHẬT REPO ĐANG CÓ**, không tạo WebApp mới. Hãy đọc toàn bộ `docs/kpi-7groups-upgrade/README_START_HERE.md` và các thư mục 00–06; tham khảo tài liệu nguồn 07. Luôn sử dụng tiếng Việt trong nhãn UI và báo cáo tiến độ.

## Bắt buộc bắt đầu bằng audit thực tế
- Chạy `pwd`, xem git status/branch; thống kê stack, package manager, routes, database/ORM, migrations, auth, tests, deployed paths. Không đoán framework.
- Đọc `CLAUDE.md` gốc, README, src/modules, API, schema, enum, RBAC và bảng KPI cũ. Dựng bảng `CURRENT -> REQUIRED -> GAP -> ACTION -> RISK -> TEST` tại `docs/KPI7_GAP_ANALYSIS.md`.
- Đánh dấu chính xác tính năng ALREADY/REUSE/MODIFY/ADD/REMOVE/UNKNOWN. Trình bày migration các enum/record cũ có số liệu thực (không tiết lộ dữ liệu nhạy cảm).
- Tạo `docs/KPI7_ADR.md`, `docs/KPI7_IMPLEMENTATION_STATUS.md`; ghi 5 nhóm và 26 mã cũ đã tồn tại tới đâu. Không ghi đè dữ liệu vận hành.

## Thứ tự ưu tiên chính sách
1. Quyết định gần nhất trong hồ sơ 7 nhóm, nhất là nguyên tắc Q190–204 và 01_NGHIEP_VU.
2. 6 tài liệu nguồn v1.0/v1.1 tại `07_TAI_LIEU_NGUON` khi phù hợp; nếu mâu thuẫn với quy định mới, ghi ADR.
3. Thiết kế tham chiếu trong 02/03 của gói này.
4. Gói 5 nhóm/26 mã trước: chỉ để migration và giữ dữ liệu lịch sử, KHÔNG tự áp thưởng/phạt, ngưỡng ABC 95, nhân U theo ca/chuyến hoặc auto xếp loại từ bộ cũ.
Nếu thiếu dữ kiện: giữ configurable + DRAFT/PENDING; không bịa approval, target hoặc điểm chính thức.

## Thực hiện theo phase; sau mỗi phase phải có code chạy và test
P0 Audit + thống kê gaps + snapshot an toàn; P1 DB migrations IAM, catalog versions, nhóm NS/LX, RBAC; P2 weekly tasks, recurring, carryover, workload, urgencies; P3 evidence, acceptance, Decimal scoring, exceptions; P4 shifts, handover, car bookings/journeys/safety; P5 monthly close, leadership approval, accountant version acknowledgement, imports/exports; P6 UI responsive, alerting, UAT P0, security, pilot, rollback.

Với MỖI phase: (i) files đổi (ii) migrations thực thi (iii) test và lệnh đã chạy kèm output (iv) FR/UAT pass/fail (v) dữ liệu cũ được giữ nguyên thế nào (vi) ADR, blocker (vii) kế tiếp. Không dùng fake button, mock API hay thông báo thành công khi chưa lưu thật. Đừng yêu cầu anh trả lời lại quyết định đã có. Chỉ xin duyệt trước thao tác có rủi ro dữ liệu, production deploy, xóa hoặc thay chính sách có hiệu lực.

## Hard constraints
- Server authoritative, Decimal/NUMERIC, transactions, idempotency, anti-duplicate earning, immutable monthly report versions.
- RBAC + row-level scoping backend, deny-by-default; accountant chỉ thấy bản chính thức được phát hành; employee chỉ KPI bản thân.
- Kỳ pilot và bảng DRAFT không ảnh hưởng đánh giá/lương; không tự động tính lương hay làm payroll integration.
- Giữ nguyên file minh chứng, lịch sử audit, phân quyền và dữ liệu thật; không đưa tên/PII vào demo public; staging data được ẩn danh.
- Ngăn xe chưa đủ điều kiện an toàn/giấy tờ đi chuyến và cấm booking trùng thực sự; riêng buffer overlap được duyệt ngoại lệ có audit.
- Không tự chấm điểm khi checklist được tick; recurring auto-accept chỉ khi đã đủ điều kiện và có nhãn minh bạch.

**Bắt đầu bằng GAP ANALYSIS, sau đó thực thi P0 và P1 trong repo hiện có.** Không dừng ở mockup hoặc kế hoạch chung. Nếu repo không có quyền đọc/chạy, báo rõ phần không kiểm chứng được.
