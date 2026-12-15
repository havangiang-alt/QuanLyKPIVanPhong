# Tiến độ nâng cấp KPI 7 nhóm

Cập nhật 15/12/2026. Đọc tệp này trước khi làm tiếp ở phiên sau.

**Tình trạng:** mã nguồn P0 đến P6 đã viết và kiểm thử trên môi trường thử riêng. **Đã cập nhật hai ứng dụng đang chạy** (cổng 3100 và 3101) ngày 15/12/2026 sau khi chủ dự án đồng ý. Bản sao lưu ngay trước khi cập nhật: `backups/20261215-070832-official`, `backups/20261215-070835-demo`. Dữ liệu điểm, báo cáo, nhân sự trước và sau cập nhật giống hệt.

Tài liệu: [GAP](KPI7_GAP_ANALYSIS.md) · [quyết định kỹ thuật](KPI7_ADR.md) · [kết quả UAT](04_KET_QUA_UAT_7_NHOM.md) · [hướng dẫn dùng](02_HUONG_DAN_SU_DUNG_7_NHOM.md) · [cài đặt, nâng cấp, lùi](01_CAI_DAT_VA_TRIEN_KHAI.md)

## 1. Theo giai đoạn

| GĐ | Đã làm | Tệp chính |
|---|---|---|
| P0 | Kiểm kê, GAP, ADR, bản chụp mã nguồn, dữ liệu phiên bản cũ để đối chiếu | `docs/KPI7_*.md`, `backups/source-truoc-kpi7-20261214.tar.gz` |
| P1 | 7 nhóm, vai trò Trưởng phòng và Kế toán, thu hẹp quyền IT, 88 mã dự thảo, ngưỡng hệ số, tiêu chí trọng yếu, ngưỡng A/B/C theo nhóm, lịch sử nhóm | `src/db/schema.ts`, `drizzle/0002`, `0003`, `src/server/{authz,session,seed}.ts`, `services/{catalog,policy,org,period}.ts`, `seed/public/kpi7_catalog.json` |
| P2 | Tuần 3 khu vực, đề xuất, ưu tiên, giãn hạn, chuyển giao, việc khẩn, quá tải, việc liên nhóm, tự tạo nháp | `services/{coordination,tasks,jobs}.ts`, `week`, `proposals`, `workload` |
| P3 | Chấm theo tiêu chí, sổ điểm chênh lệch, tự nghiệm thu có nhãn | `src/domain/kpi.ts`, `services/{execution,jobs}.ts` |
| P4 | Lịch ca, đổi ca, bàn giao hai bên, nhật ký; xe, đặt xe, an toàn, chuyến đi, bảo dưỡng; kiểm tra chất lượng | `services/{shifts,vehicles,quality}.ts`, `shifts`, `vehicles`, `quality` |
| P5 | Không đánh giá, tách phần khi chuyển nhóm, dự báo, bản tổng hợp cho Kế toán, so sánh V1/V2, xác nhận từng bản, lịch sử nhập | `services/{monthly,accounting,reports}.ts`, `accounting` |
| P6 | Menu theo vai trò, thông báo cần xác nhận, dữ liệu demo 7 nhóm, kiểm thử giao diện, lùi phiên bản | `src/components/app/*`, `scripts/{seed-demo,run-jobs}.ts`, `tests/`, `drizzle/rollback/kpi7_down.sql`, `docker-compose.yml` |

## 2. Cơ sở dữ liệu

- `0002_kpi7_expand`: thêm 20 bảng (tổng 52) và các cột mới. Không xóa bảng, cột nào.
- `0003_kpi7_integrity`: chống sửa/xóa sổ điểm, quyết định điều phối và chữ ký bàn giao; chống trùng lịch; ghi bổ sung sổ điểm và lịch sử nhóm từ dữ liệu đang có.
- Cần tiện ích `btree_gist` (có sẵn trong ảnh `postgres:16-alpine`).

## 3. Kết quả chạy thật

| Kiểm tra | Kết quả |
|---|---|
| Trước khi sửa | 72/72 ca đạt |
| `npm run typecheck`, `npm run build` | Đạt |
| `npm run lint` | 0 lỗi, 3 cảnh báo có từ trước |
| `npm test` | 116/116 đạt: 72 ca cũ (hồi quy) và 44 ca mới |
| `npm run test:e2e` | 15/15 đạt, gồm mọi màn hình trên máy tính và điện thoại, mọi cửa sổ ở 4 cỡ màn hình |
| Bộ tính đối chiếu của hồ sơ | 3/3 đạt |
| Nâng cấp trên dữ liệu phiên bản cũ (1 kỳ khóa, 128 lượt việc, 90 lần nghiệm thu) | Vân tay của 10 nhóm dữ liệu giống hệt trước và sau |
| Lùi cấu trúc rồi nâng cấp lại | Đạt, dữ liệu giống hệt; từ chối lùi khi đã có dữ liệu mới |
| Sao lưu hai CSDL đang dùng, khôi phục thử | Đạt: `backups/20261215-065500-official`, `backups/20261215-065503-demo`; 32 bảng và dữ liệu điểm khớp |
| Nâng cấp trên bản sao của hai CSDL đang dùng | Đạt: điểm, báo cáo, nhân sự giống hệt; mở lại 5 báo cáo đã khóa, mã băm khớp. Đã xóa bản sao sau khi thử |

Một số ca cũ được sửa kỳ vọng vì quy định đổi: IT không còn duyệt thay, số nhóm 5 → 7, quy chế cũ không duyệt mới, bản báo cáo bị thay thế vẫn tải được, dự thảo phải duyệt lại.

## 3b. Bổ sung 15/12/2026: giao việc tự động theo lịch lặp lại

- Service mới `src/server/services/recurring.ts`: lịch việc theo từng người, chu kỳ hằng tuần / 2 tuần / hằng tháng, việc chung chia điểm đều hoặc theo tỷ lệ, sao chép lịch, tạo nháp cả tuần cho mọi nhóm, giao việc cả tuần bằng một lệnh.
- Migration `drizzle/0005_recurring_templates.sql` (chỉ thêm cột: `shares`, `recurrence`, `anchor_week`, `updated_at` và ràng buộc kiểm tra). Mẫu cũ mặc định "Hằng tuần", chia đều.
- API: `GET/POST /work-templates`, `PATCH/DELETE /work-templates/{id}`, `POST /work-templates/copy`, `POST /work-templates/generate-all`, `GET/POST /work-plans/week`.
- Màn hình "Lịch việc lặp lại" thay "Việc định kỳ". Nhân viên mọi nhóm được tự đề xuất việc (bỏ giới hạn 3 nhóm).
- Kiểm thử: 7 ca tích hợp mới (không tạo trùng, chu kỳ 2 tuần/tháng, chia 60/40, người nghỉ bị bỏ qua, giao cả tuần, đề xuất mọi nhóm) và 1 ca giao diện.

## 4. Chưa làm hoặc chưa kiểm chứng

- MFA và SSO: chưa có (OPEN-11).
- Trừ điểm nộp muộn: chưa bật (OPEN-06). Hệ thống chỉ ghi "Nộp sau hạn".
- Minh chứng dạng liên kết: nhập vào ghi chú kết quả, chưa có ô riêng.
- Chưa quét virus tệp tải lên, chưa gửi email, chưa đặt lịch sao lưu tự động.
- Chưa thử tải nhiều người dùng đồng thời, iPhone/Safari thật, máy chủ Linux.
- Chưa có nghiệm thu của người dùng thật và chưa chạy thử 1 tháng song song.
- `CLAUDE.md` ở gốc dự án vẫn mô tả bản 5 bộ phận; khi khác nhau, theo hồ sơ 7 nhóm và `KPI7_ADR.md`.

## 5. Quyết định của công ty đang chờ

| Mã | Nội dung | Khi chưa quyết |
|---|---|---|
| OPEN-01, 02 | Duyệt 88 mã và tiêu chí từng mã | Mã chưa duyệt không giao được ở kỳ mới |
| OPEN-03 | Ngưỡng hệ số 1,5 và 2 | Chỉ dùng hệ số 1 |
| OPEN-04 | Điểm tối thiểu từng người, từng tháng | Không xếp loại, không khóa được kỳ |
| OPEN-05 | Ngưỡng A/B (đề xuất 100/80) và tháng bắt đầu | Vẫn chạy theo quy chế cũ |
| OPEN-06 | Mức trừ khi nộp muộn | Không trừ |
| OPEN-07 | Bật tạo nháp tự động; thời hạn tự nghiệm thu | Tắt |
| OPEN-08 | Việc qua hai tháng ghi vào tháng nào | Tạm theo ngày kết thúc, chặn khóa kỳ |
| OPEN-12 | Thời gian đệm giữa hai lượt xe | Không áp dụng |
| ADR 9, 10, 12, 14, 15 | Các điểm hồ sơ chưa nói rõ | Đang theo cách ghi trong ADR |

## 6. Việc tiếp theo

1. CSDL demo hiện có sẽ được bổ sung danh mục nhưng không có nhân viên Nhân sự, Lái xe. Muốn xem đủ 7 nhóm cần tạo lại dữ liệu demo bằng `npm run db:reset:demo` (xóa dữ liệu demo cũ, cần chủ dự án đồng ý).
2. Công ty quyết định mục 5, chạy thử ít nhất 1 tháng.
