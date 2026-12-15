# GAP Analysis – Nâng cấp từ 5 bộ phận lên 7 nhóm

Lập ngày 14/12/2026, trước khi sửa mã nguồn. Căn cứ: đọc toàn bộ mã nguồn trong `src`, `drizzle`, `scripts`, `tests` và hồ sơ `docs/kpi-7groups-upgrade` (gồm 6 tệp nguồn trong thư mục 07).

**Kết luận:** nâng cấp tại chỗ, không viết lại. Ứng dụng đã có phần khó nhất (phiên bản bất biến, snapshot điểm, khóa kỳ, phân quyền tại API). Phần thiếu chủ yếu là ba nhóm chức năng mới: lịch ca, xe, cổng Kế toán; và một chế độ tính điểm mới chạy song song với chế độ cũ.

Phân loại: **ALREADY** đã đáp ứng · **REUSE** dùng lại nguyên khối · **MODIFY** có nhưng phải sửa · **ADD** chưa có · **REMOVE** không áp dụng cho kỳ mới · **UNKNOWN** chưa đủ căn cứ.

## 1. Hiện trạng kỹ thuật

| Hạng mục | Hiện trạng thực tế |
|---|---|
| Frontend và backend | Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4, shadcn/ui; API REST `src/app/api/v1` (89 route), nghiệp vụ ở `src/server/services` |
| CSDL | PostgreSQL 16, Drizzle ORM; 2 migration (`0000_init`, `0001_integrity`), 32 bảng, trigger chống sửa/xóa lịch sử |
| Đăng nhập | Cookie phiên HttpOnly, Argon2id, liên kết kích hoạt một lần, giới hạn tần suất. Chưa có SSO, MFA |
| Phân quyền | 4 vai trò, phạm vi bộ phận có ngày hiệu lực, kiểm tra ở API và service |
| Trạng thái giao diện | SWR, bộ lọc lưu trên URL |
| Tính điểm | `decimal.js` + `NUMERIC`, snapshot tại thời điểm giao |
| Kiểm thử | Vitest 72 ca (đơn vị + tích hợp với PostgreSQL thật), Playwright 10 ca |
| Triển khai | Docker Compose: `db`, `migrate`, `app` (3100), `app-demo` (3101) |
| Kho mã nguồn | Chưa phải kho Git, không có commit để đối chiếu. Đã lưu bản chụp mã nguồn `backups/source-truoc-kpi7-20261214.tar.gz` |
| Dữ liệu hiện hữu | Lần kiểm tra gần nhất (14/12/2026): CSDL chính thức có 5 bộ phận, 64 mã (26 kế thừa trạng thái đã chốt, 38 dự thảo), 21 nhân sự, 0 tài khoản, 0 việc, 0 kỳ khóa. CSDL demo có 1 kỳ đã khóa |

Kiểm thử nền trước khi sửa: `tsc` đạt, `eslint` 0 lỗi, `vitest` 72/72 đạt.

## 2. Đối chiếu chức năng

| Chức năng | Hiện trạng | Yêu cầu mới | Khoảng cách | Giải pháp | Mức ưu tiên |
|---|---|---|---|---|---|
| Tài khoản (FR-001) | **MODIFY** 4 vai trò | 5 vai trò: nhân viên, Trưởng phòng HC, lãnh đạo, Kế toán, IT | Thiếu Trưởng phòng toàn 7 nhóm và Kế toán | Thêm `OFFICE_HEAD`, `ACCOUNTANT`; giữ `DEPARTMENT_MANAGER` làm vai trò ủy quyền theo nhóm | P0 |
| Phân quyền (FR-002) | **MODIFY** Quản trị được duyệt thay nếu ghi lý do | IT không được duyệt điểm, mặc định không xem KPI | Quyền quản trị đang rộng hơn | Tách quyền duyệt khỏi Quản trị ở API; cập nhật kiểm thử | P0 |
| 7 nhóm | **MODIFY** 5 bộ phận | Thêm Nhân sự, Lái xe | Thiếu 2 nhóm | Migration thêm `NS`, `LX`; không đổi mã cũ | P0 |
| Lịch sử nhóm của nhân viên | **ADD** Chỉ có nhóm hiện tại | Chuyển nhóm giữa tháng, tách phần theo nhóm | Đóng kỳ cũ sau khi chuyển nhóm sẽ lấy sai nhóm | Bảng `group_memberships`, tính theo thời điểm | P1 |
| Danh mục KPI (FR-003) | **MODIFY** Có phiên bản, duyệt, ngừng dùng | Thêm ngưỡng hệ số, tiêu chí trọng yếu, hướng dẫn 100/70/50/0, tự nghiệm thu | Thiếu trường | Thêm cột trên `job_versions` | P0 |
| 88 mã | **MODIFY** 64 mã, 26 mã coi là đã chốt | 88 mã đều phải rà soát lại | 26 mã kế thừa không đủ điều kiện ở chế độ mới | Thêm 24 mã NS/LX dự thảo; tạo bản dự thảo rà soát cho 26 mã; kỳ mới chỉ nhận phiên bản được lãnh đạo duyệt trong phần mềm | P0 |
| Nhập Excel (FR-004) | **ALREADY** Xem trước, báo lỗi, không ghi đè | Thêm lịch sử nhập | Chưa lưu vân tay tệp | Bảng `import_batches` | P1 |
| Công thức điểm | **MODIFY** B×U×Q×share×R + thưởng − phạt | D×2×Q×share×R, không U, không thưởng/phạt | Khác công thức | `kpi_policies.calc_mode`: `LEGACY_5` và `KPI7`. Kỳ cũ giữ công thức cũ | P0 |
| Ngưỡng hệ số quy mô | **ADD** Chỉ cần ghi lý do | Theo ngưỡng được duyệt của từng mã | Thiếu ngưỡng | Mã chưa có ngưỡng được duyệt chỉ nhận hệ số 1 | P0 |
| Chia điểm phối hợp (FR-010) | **REUSE** Tổng 100%, trigger kiểm tra | Như hiện có | Tỷ lệ tùy chỉnh đang tắt | Chế độ mới cho phép tỷ lệ tùy chỉnh do trưởng phòng duyệt | P0 |
| Giao liên nhóm (FR-009) | **ADD** Chỉ cùng bộ phận | Người nhóm khác được tham gia, điểm về cá nhân | Bị chặn | Cho phép khi người giao quản lý cả hai nhóm; khóa kỳ kiểm tra theo mọi nhóm liên quan | P0 |
| Chỉ tiêu tháng (FR-005) | **ALREADY** Phiên bản, duyệt, lý do | Như hiện có | – | Dùng lại | P0 |
| Ngưỡng A/B/C (FR-016) | **MODIFY** Một ngưỡng toàn công ty | Theo kỳ và theo nhóm; tham khảo 100/80 | Chưa theo nhóm | Bảng `grade_policies` ghi đè theo nhóm | P1 |
| Không đánh giá (FR-016) | **ADD** Nghỉ cả tháng bị bỏ khỏi bảng | Kết quả riêng "Không đánh giá" | Thiếu trạng thái | `evaluation_status`, quyết định của lãnh đạo | P0 |
| Kế hoạch tuần (FR-006/007) | **MODIFY** Phụ trách lập, công bố | Nhân viên HC/NS/LX đề xuất; nhóm khác sinh nháp định kỳ | Thiếu đề xuất và lịch tự động | Bảng `task_proposals`; tác vụ `npm run jobs` | P0 |
| Tuần 3 khu vực (FR-008) | **ADD** Chỉ theo tuần giao | Chuyển tiếp / Theo kế hoạch / Phát sinh | Việc kéo dài không hiện ở tuần sau | Tính khi đọc, cùng một mã việc, không nhân bản | P0 |
| Ưu tiên, đổi hạn | **MODIFY** Có đổi hạn; ưu tiên chỉ đặt lúc giao | Điều phối khẩn có trước/sau | Thiếu đổi ưu tiên, chuyển người, ghi tác động | Bảng `task_decisions` | P0 |
| Báo quá tải | **ADD** | Nhân viên báo, trưởng phòng quyết định | Thiếu | Bảng `overload_requests` | P1 |
| Minh chứng (FR-011) | **ALREADY** Tệp riêng, kiểm tra nội dung, phân quyền tải | Thêm liên kết/ghi chú | Ghi chú đã có | Giữ nguyên | P0 |
| Nghiệm thu (FR-012) | **MODIFY** 4 mức, lý do, chống trùng | Tiêu chí trọng yếu chặn 100% | Chưa chấm theo tiêu chí | Cột `criteria_results`, quy tắc chặn | P0 |
| Nghiệm thu lại (FR-013) | **MODIFY** Bản mới thay bản cũ | Sổ điểm ghi chênh lệch | Chưa có sổ chênh lệch | Bảng `task_score_ledger`, đối chiếu khi khóa kỳ | P0 |
| Tự nghiệm thu định kỳ | **ADD** | `AUTO_NO_EXCEPTION`, có nhãn | Thiếu | Tác vụ định kỳ, chỉ chạy khi lãnh đạo đã đặt thời hạn và mã cho phép | P0 |
| Tranh chấp (FR-014) | **REUSE** Khiếu nại 3 bước | Như hiện có | – | Dùng lại | P0 |
| Chốt kỳ (FR-015) | **MODIFY** Nêu lý do chặn, khóa, sửa có kiểm soát | Giảm việc khách quan không tự chặn | Quy chế cũ bắt buộc ngoại lệ khi thiếu việc | Chế độ mới chuyển thành cảnh báo | P0 |
| Báo cáo (FR-017/018) | **MODIFY** PDF/XLSX/CSV, V1/V2 | Tải lại được bản cũ, so sánh V1/V2 | Bản bị thay thế không tải được | Mở quyền tải, thêm bảng so sánh | P0 |
| Kế toán tiếp nhận (FR-019) | **ADD** Chỉ gửi tệp | Xác nhận từng phiên bản, trạng thái xử lý | Thiếu | Bảng `report_deliveries`, màn hình riêng | P0 |
| Lịch ca (FR-020) | **ADD** | Ca, vị trí, đổi người, chống trùng | Thiếu | Bảng `shifts` | P0 |
| Bàn giao ca (FR-021) | **ADD** | Hai người tự xác nhận | Thiếu | Bảng `shift_handovers`, `shift_logs` | P0 |
| Lịch xe (FR-022) | **ADD** | Chặn trùng xe, thời gian đệm | Thiếu | Bảng `vehicles`, `vehicle_bookings` + ràng buộc loại trừ | P0 |
| An toàn xe (FR-023) | **ADD** | Chặn xe hết hạn giấy tờ/có sự cố | Thiếu | `vehicle_checks`, `vehicle_incidents` | P0 |
| Nhật ký chuyến (FR-024) | **ADD** | Giờ, km, chi phí; không tự cộng điểm | Thiếu | Cột thực tế trên lượt đặt xe, gom về 1 việc LX.01/tuần | P0 |
| Bảo dưỡng xe (FR-025) | **ADD** | Cảnh báo hạn | Thiếu | `vehicle_services`, tác vụ cảnh báo | P1 |
| Thông báo (FR-026) | **MODIFY** Trong ứng dụng, chống trùng | Phân biệt đã gửi/đọc/xác nhận | Thiếu xác nhận và mức ưu tiên | Thêm cột | P1 |
| Nhật ký, sao lưu (FR-027) | **ALREADY** Nhật ký chỉ thêm, sao lưu/khôi phục có đối chiếu | Như hiện có | – | Dùng lại | P0 |
| Kiểm tra chất lượng (FR-028) | **ADD** | Kế hoạch, người kiểm tra, lỗi, khắc phục | Thiếu | `quality_inspections`, `quality_findings` | P1 |
| Dashboard (FR-017) | **MODIFY** Theo bộ phận, tách tạm tính/chính thức | Thêm dự báo 3 kịch bản | Thiếu dự báo | Tính khi xem, gắn nhãn DỰ BÁO | P1 |
| Giao diện responsive | **ALREADY** Đã thử 4 cỡ màn hình | Như hiện có | – | Dùng lại bộ thành phần | P1 |
| Điểm cộng/trừ +10/−15 | **REMOVE** với kỳ mới | Không mặc định áp dụng | Đang bật ở chính sách cũ | Chính sách mới có trần 0; kỳ cũ giữ nguyên | P0 |
| Nhân số lượng U | **REMOVE** với kỳ mới | Không nhân theo ca/chuyến | Đang có | Chế độ mới chỉ nhận U = 1 | P0 |
| Phạt chậm 10/20/30% | **UNKNOWN** Chưa có | OPEN-06 chưa duyệt thứ tự tính | Chưa đủ căn cứ | Chỉ ghi nhận nộp muộn, không trừ điểm | – |
| MFA, SSO | **UNKNOWN** Chưa có | Ưu tiên cho người duyệt | Phụ thuộc hạ tầng (OPEN-11) | Chưa làm, nêu trong báo cáo | – |
| Cải tiến, phân tích nâng cao (FR-029/030) | Chưa có | Giai đoạn 2 và 3 | Ngoài MVP | Không làm | – |

## 3. Xung đột giữa hồ sơ mới và hệ thống cũ

| Mã | Cách xử lý trong bản nâng cấp |
|---|---|
| MIG-01 phạm vi | Thêm NS, LX và 24 mã dự thảo; 64 mã cũ giữ nguyên lịch sử |
| MIG-02 ngưỡng A/B/C | Chính sách mới 100/80 ở trạng thái dự thảo, không đổi kỳ cũ |
| MIG-03 công thức | Hai chế độ song song, chọn theo chính sách hiệu lực của từng tháng |
| MIG-04 chuyến xe | Chuyến là nhật ký; gom về một việc LX.01 mỗi người mỗi tuần |
| MIG-05 ca trực | Ca là dữ liệu vận hành; tích checklist không sinh điểm |
| MIG-06 báo cáo | Dùng lại phiên bản bất biến, thêm tiếp nhận của Kế toán |
| MIG-07 việc khẩn | Lưu trước/sau và lý do, không tự kết luận lỗi |
| MIG-08 nhân sự | 14 mã NS ghi rõ phạm vi không kê khai BHXH, không tính lương |
| MIG-09 nghỉ hợp lệ | Trạng thái Không đánh giá, không phải 0 hoặc C |
| MIG-10 khóa kỳ | Giữ cơ chế hiện có, kỳ đã khóa bất biến |

## 4. Điểm hồ sơ chưa nhất quán cần lưu ý

- Hồ sơ ghi quyền xem của IT là "chỉ kỹ thuật" nhưng màn hình UI-22 cho IT nhập Excel. Cách xử lý: IT nhập danh mục và hồ sơ nhân sự (luôn ở dạng dự thảo), không xem điểm.
- Hồ sơ không nhắc tới vai trò phụ trách từng bộ phận đang có. Giữ lại để không phá quyền cũ; công ty có thể không cấp vai trò này.
- SRS FR-010 ghi tổng tỷ lệ ≤ 1, rulebook ghi = 1 khi phân bổ hết quỹ. Áp dụng = 1 vì CSDL đã có trigger bắt buộc và tránh điểm thất lạc.
- Câu lệnh giao việc nói hồ sơ nằm ở `KPI_7N_ClaudeCode_Update_v2/` và `docs/kpi-7groups-upgrade/`. Đã chép nguyên bộ vào đường dẫn thứ hai, giữ bản gốc.

## 5. Phương án migration

1. Chỉ thêm bảng, cột, chỉ mục. Không xóa bảng hoặc cột nào.
2. Nới lỏng ba chỗ cũ, mỗi chỗ có ràng buộc thay thế: `monthly_employee_scores` cho phép mục tiêu, KPI, xếp loại để trống khi "Không đánh giá"; `task_reviews` cho phép trống người nghiệm thu khi hệ thống tự nghiệm thu; `task_progress` cho phép trống người thao tác với tác vụ hệ thống.
3. Điểm lịch sử không tính lại. Sổ điểm được ghi bổ sung từ kết quả nghiệm thu đang hiệu lực.
4. Chế độ mới chỉ bật ở tháng có chính sách `KPI7` được lãnh đạo duyệt; chưa duyệt thì mọi thứ chạy như cũ. Đây là công tắc chạy thử.
5. Đối chiếu trước/sau bằng dấu vân tay điểm trên bản sao dữ liệu; có tập lệnh lùi cấu trúc và từ chối chạy khi đã phát sinh dữ liệu mới.
6. Chạy trên CSDL thật chỉ sau khi sao lưu thành công.
