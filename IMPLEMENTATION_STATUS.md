# Trạng thái triển khai – Web App KPI khối văn phòng

> Tệp này mô tả bản 5 bộ phận. Bản nâng cấp 7 nhóm: xem [docs/KPI7_IMPLEMENTATION_STATUS.md](docs/KPI7_IMPLEMENTATION_STATUS.md).

Cập nhật 14/12/2026. Kết quả dưới đây là kết quả chạy thật trên máy phát triển (Windows 11, Docker 29.6).

**Tóm tắt:** cả 8 giai đoạn đã có ứng dụng chạy được. Luồng giao việc → nhân viên hoàn thành → nghiệm thu → tính KPI → lãnh đạo phê duyệt → xuất báo cáo đã chạy trọn qua giao diện trên dữ liệu demo. Bản chính thức chưa thể khóa KPI cho tới khi công ty hoàn tất các quyết định ở mục 4.

Tài liệu: [cài đặt và sao lưu](docs/01_CAI_DAT_VA_TRIEN_KHAI.md), [hướng dẫn sử dụng](docs/02_HUONG_DAN_SU_DUNG.md), [kết quả UAT](docs/03_KET_QUA_UAT.md), [lựa chọn công nghệ](docs/adr/0001-lua-chon-cong-nghe.md).

## 1. Theo giai đoạn

| GĐ | Chức năng hoàn thành | Tệp chính |
|---|---|---|
| 1. Khởi tạo, CSDL, Docker | Next.js + TypeScript, PostgreSQL 16, 3 CSDL tách biệt (chính thức, demo, kiểm thử), hai vai trò CSDL ít quyền, nạp dữ liệu lặp lại an toàn | `docker-compose.yml`, `Dockerfile`, `docker/`, `drizzle/`, `src/db/`, `scripts/`, `.env.example` |
| 2. Tài khoản, nhân sự, phân quyền | Đăng nhập/đăng xuất, kích hoạt bằng liên kết một lần, đổi/đặt lại mật khẩu, khóa tài khoản, 4 vai trò, phạm vi nhiều bộ phận, nhập/xuất CSV nhân sự, nhật ký | `src/server/{session,authz,audit,api}.ts`, `services/{auth,org}.ts`, `admin/{users,employees,departments,audit-log}` |
| 3. Danh mục, cấu hình KPI | 64 mã, phiên bản bất biến, duyệt từng mã hoặc hàng loạt, nhập Excel; ngưỡng ABC theo phiên bản; điểm tối thiểu mặc định và từng người-tháng | `services/{catalog,policy,period}.ts`, `catalog`, `admin/{kpi-settings,kpi-targets}` |
| 4. Kế hoạch tuần, giao việc, tiến độ | Nháp/công bố, sao chép tuần, việc định kỳ, việc đột xuất, chia nhóm, xem trước điểm, chặn trùng, đổi hạn, hủy | `services/tasks.ts`, `work-plans`, `work-templates`, `tasks`, `my/tasks` |
| 5. Minh chứng, nghiệm thu, khiếu nại | Tải tệp có kiểm tra nội dung, nghiệm thu 100/70/50/0, trả lại bổ sung, mở lại, khiếu nại 3 bước, ngoại lệ, điểm cộng/trừ | `services/{execution,disputes}.ts`, `reviews`, `appeals`, `exceptions` |
| 6. KPI tháng | Tính tự động, xếp loại, nêu rõ điều kiện chặn, trình, trả lại, khóa, bản hiệu chỉnh N+1 | `src/domain/kpi.ts`, `services/monthly.ts`, `monthly/*`, `my/kpi` |
| 7. Dashboard, báo cáo | Dashboard 3 cấp, 6 báo cáo, PDF/XLSX/CSV, in, lịch sử, thông báo | `services/{overview,reports}.ts`, `src/server/render.ts`, `dashboard`, `reports`, `history` |
| 8. Demo, kiểm thử, hoàn thiện | Dữ liệu demo 2 tháng, kiểm thử tự động, sao lưu/khôi phục, tài liệu | `tests/`, `scripts/{seed-demo,backup,restore}`, `docs/` |

Service nằm trong `src/server/services`, màn hình trong `src/app/(app)`, 89 route REST trong `src/app/api/v1`. Trong các tệp tài liệu gốc chỉ có `.gitignore` được bổ sung.

**CSDL:** migration `0000_init.sql` (bảng, ràng buộc) và `0001_integrity.sql` (trigger chặn sửa/xóa kết quả nghiệm thu, nhật ký, báo cáo đã khóa; quyền của vai trò ứng dụng).

## 2. Kết quả chạy và kiểm thử

| Việc kiểm tra | Kết quả |
|---|---|
| `npm run typecheck`, `npm run build` | Đạt |
| `npm run lint` | 0 lỗi, 3 cảnh báo (chuyển trang bằng `location.assign`, chủ ý để xóa trạng thái phiên) |
| `npm test` | 72/72 đạt, gồm 400 tổ hợp khớp `REFERENCE_CALCULATOR.py` |
| `npm run test:e2e` | 10/10 đạt, gồm luồng đầy đủ, vị trí và nút của các cửa sổ chức năng ở 4 cỡ màn hình, và 38 màn hình trên máy tính lẫn điện thoại (không lỗi console, không tràn ngang) |
| `docker compose up -d --build` | 3 dịch vụ healthy, migration và nạp dữ liệu đạt |
| Dữ liệu chính thức | 5 bộ phận, 64 mã (26 đã duyệt, 38 dự thảo), 21 nhân sự, 0 tài khoản, 0 điểm tối thiểu, ngày sinh để trống |
| Sao lưu → khôi phục → đưa vào sử dụng (bản demo) | Đạt: 32 bảng khớp, PDF/XLSX/CSV và minh chứng sau khôi phục giống trước. Tệp sao lưu bị sửa thì bị từ chối |
| UAT theo bộ tài liệu | 88/89 ca đạt, gồm 73/73 ca P0. Ca chưa làm là FR-055 (P2, email/SSO/kế toán) |
| PDF, XLSX, CSV | Đã mở xem: cùng số liệu, cùng mã băm, có kỳ, mã phát hành, người duyệt |

## 3. Chưa làm hoặc còn giới hạn

- **Email:** chưa gửi email. Thông báo nằm trong ứng dụng, liên kết kích hoạt do quản trị tự gửi.
- **HTTPS:** chưa kèm reverse proxy, cần cấu hình khi dùng qua Internet.
- **Sao lưu tự động:** có lệnh, chưa đặt lịch. Bản sao lưu không mã hóa.
- **Tệp tải lên** được kiểm tra loại và nội dung, chưa quét virus.
- **Thư viện:** `npm audit` còn báo lỗ hổng ở phụ thuộc gián tiếp của `exceljs` (2 mức cao: `exceljs`/`unzipper`) và `drizzle-kit` (mức trung bình, chỉ dùng khi phát triển). Lỗ hổng `unzipper` nằm ở bước giải nén tệp; ứng dụng chỉ dùng `exceljs` để tạo tệp, không đọc tệp người dùng bằng thư viện này. Cách sửa tự động sẽ hạ `exceljs` về bản 1.7 nên chưa áp dụng.
- **Chưa thử:** máy chủ Linux, nhiều người dùng đồng thời với tải lớn, Safari/iPhone thật.
- `tools/validate_package.py` của bộ tài liệu chưa chạy được do máy thiếu thư viện Python `yaml`. Số lượng dữ liệu nguồn đã được kiểm thử riêng.
- Dự án chưa phải kho Git, nên chưa có CI.

## 4. Nội dung cần quản lý quyết định

**Bắt buộc trước khi khóa KPI chính thức** (nhập tại màn hình Điều kiện vận hành):

| Mã | Cần quyết định |
|---|---|
| BLOCK-02 | Điểm KPI tối thiểu của từng người, từng tháng |
| BLOCK-03 | Ai phụ trách từng bộ phận, ai là lãnh đạo ký duyệt |
| BLOCK-04 | Tháng bắt đầu chạy thử 2 tháng |
| BLOCK-06 | Việc nằm giữa hai tháng ghi điểm vào tháng nào. Đề xuất: tháng của ngày kết thúc |
| – | Duyệt chính sách KPI (A từ 95, B từ 80 theo quy chế nguồn; hoặc mức khác) |

**Bắt buộc theo từng bộ phận:** BLOCK-01, duyệt 38 mã dự thảo. Lễ tân, Tạp vụ, Nhà bếp, Bảo vệ chưa giao việc chính thức được cho tới khi có mã được duyệt.

**Không chặn vận hành:** BLOCK-05 (vi phạm nghiêm trọng có đổi xếp loại không; hiện phần mềm không tự đổi), BLOCK-07 (hạn khiếu nại; hiện không giới hạn), BLOCK-08 (chia tỷ phần khác chia đều; hiện tắt), BLOCK-09 (tài khoản Kế toán; hiện chỉ gửi tệp), BLOCK-10 (tính lương; không làm).

**Câu hỏi thêm:** nhân viên nghỉ cả tháng có cần kết quả "không xếp loại" không? Hiện người nghỉ và không có việc được liệt kê ở cảnh báo, không nằm trong bảng.

## 5. Điểm chưa thống nhất giữa các tài liệu và cách đã xử lý

Đề nghị quản lý xác nhận các dòng có dấu (*).

| Điểm chưa thống nhất | Cách đã xử lý |
|---|---|
| (*) Quy chế Điều 11: được giao ít điểm hơn mức tối thiểu | Luôn cần ngoại lệ được lãnh đạo quyết định trước khi xếp loại. Nếu điểm giao giảm thêm sau quyết định thì phải quyết định lại |
| (*) Quy trình nói chỉ khiếu nại mới/chuyển cấp chặn khóa; SRS và CLAUDE.md nói mọi khiếu nại chưa giải quyết | Mọi khiếu nại chưa kết thúc đều chặn, kể cả đã giải trình |
| (*) Hủy việc | Do nhân viên: giữ điểm giao, điểm đạt 0. Do khách quan hoặc giao nhầm: tạo ngoại lệ để lãnh đạo xác nhận |
| (*) Người vừa phụ trách vừa là nhân viên | Không được tự nghiệm thu, tự duyệt điểm tối thiểu, ngoại lệ, khiếu nại của mình; lãnh đạo làm |
| (*) Khóa tháng khi tháng chưa kết thúc | Cho phép, có cảnh báo |
| SRS ghi 12 nhóm con, dữ liệu nguồn có 49 cặp bộ phận–nhóm | Giữ theo dữ liệu nguồn |
| Mã LT.01–LT.03 có tiền tố giống Lễ tân nhưng thuộc Hành chính | Theo cột bộ phận trong nguồn, không suy từ tiền tố |
| Tên trường API khác nhau giữa hợp đồng API và OpenAPI | Theo OpenAPI (`acceptanceRate`, `outcome`) |
| Hệ số quy đổi có ở cả mã công việc và chính sách | Chỉ dùng hệ số của chính sách |
| CSDL mẫu cố định mức nghiệm thu và quy mô, FR-018 yêu cầu theo phiên bản | Kiểm tra theo chính sách đang hiệu lực |
| Mã chính sách `KPI-KVP-PILOT` và `KPI-KVP-1.0-THU` | Dùng mã trong dữ liệu nạp |
| "Quá tải" không có ngưỡng trong tài liệu | Chỉ hiện điểm tuần bên cạnh điểm tối thiểu tháng |
