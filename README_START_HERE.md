# BỘ PHÂN TÍCH THIẾT KẾ WEB APP KPI KHỐI VĂN PHÒNG — V3

**Phạm vi:** Hành chính, Lễ tân, Tạp vụ, Nhà bếp, Bảo vệ; dữ liệu tham chiếu 21 nhân sự; danh mục 64 mã (30/9/6/9/10). **Trạng thái:** đặc tả để phát triển, KHÔNG phải quy chế KPI đã được phê duyệt hoặc phần mềm đã chạy.

## Cấu trúc và đường đọc

| Đường dẫn | Nội dung |
|---|---|
| `CLAUDE.md` | Chỉ thị cho Claude Code: phương pháp xây dựng, ưu tiên, checkpoint, điều kiện hoàn thành |
| `01_nghiep_vu/01_BRD_SRS.md` | Phạm vi, 55 yêu cầu chức năng, trường hợp sử dụng, điều kiện nghiệm thu |
| `01_nghiep_vu/02_KPI_RULEBOOK.md` | Công thức, phiên bản, điểm sàn, ABC tùy chỉnh, ví dụ và tất cả ngoại lệ |
| `01_nghiep_vu/03_WORKFLOWS.md` | Luồng tuần, luồng tháng, trạng thái, giải quyết khiếu nại và thay đổi |
| `01_nghiep_vu/04_DECISIONS_OPEN.md` | Dữ kiện đã xác nhận; đề xuất kỹ thuật; vấn đề bắt buộc cấu hình/phê duyệt |
| `02_thiet_ke/01_SCREENS_UI_UX.md` | Danh sách màn hình, trường dữ liệu, thao tác và phản hồi UI |
| `02_thiet_ke/02_RBAC.md` | Ma trận phân quyền 4 tác nhân; giới hạn theo bộ phận và cá nhân |
| `02_thiet_ke/03_DATA_MODEL.md` | Mô hình dữ liệu, ràng buộc, lifecycle, ERD, tích hợp báo cáo |
| `03_ky_thuat/01_ARCHITECTURE_SECURITY.md` | Kiến trúc, bảo mật, vận hành, triển khai, sao lưu |
| `03_ky_thuat/02_API_CONTRACT.md` | Hợp đồng REST API, mẫu JSON, mã lỗi và phân quyền |
| `03_ky_thuat/03_DATABASE_POSTGRES.sql` | DDL PostgreSQL tham khảo để triển khai migrations |
| `03_ky_thuat/openapi_core.yaml` | Hợp đồng OpenAPI mô-đun cốt lõi để Claude mở rộng |
| `04_kiem_thu/UAT_CASES.csv` | Tình huống kiểm thử nghiệp vụ, API, RBAC, bảo mật và in báo cáo |
| `04_kiem_thu/REFERENCE_CALCULATOR.py` | Bộ tính KPI độc lập dùng Decimal, kiểm thử đối chiếu |
| `05_ke_hoach/IMPLEMENTATION_BACKLOG.csv` | Epic/stories, độ ưu tiên, tiêu chuẩn Done |
| `05_ke_hoach/REQUIREMENTS_TRACEABILITY.csv` | Đối chiếu yêu cầu → màn hình/API/kiểm thử |
| `seed/public/jobs_64.json` | **64 đầu việc lấy trực tiếp từ Excel chuẩn hóa mới nhất**, không suy diễn mô tả |
| `seed/public/departments.json` | 5 bộ phận |
| `seed/public/kpi_policy_draft.json` | Thông số chính sách đang ở dạng DỰ THẢO |
| `seed/private/employees_21_from_source.csv` | 21 nhân sự thực tế + SĐT/email hiện có. **DỮ LIỆU CÁ NHÂN — KHÔNG COMMIT/ĐƯA LÊN PUBLIC** |
| `reference_private/` | Sáu tệp nguồn để đối chiếu; có dữ liệu cá nhân, không đưa repository công khai |
| `docx/` | Bản tóm lược có định dạng Word cho người quản lý |

## 4 quy tắc nguồn sự thật
1. **Danh mục chính xác 64 mã từ tệp `Danh_muc_KPI_5_bo_phan_64_cong_viec_MO_TA_CHUAN_HOA.xlsx`, sheet `01_DANH_MUC_64`**. Giữ nguyên mô tả, phạm vi, độ khó và trạng thái phê duyệt trong seed. Có **26 mã Hành chính kế thừa đã chốt**, **38 mã còn chờ phê duyệt** từng trường hợp. Không được tự bật dùng chính thức 38 mã này.
2. Căn cứ nhân sự từ `Thong_tin_khoi_van_phong(1).xlsx`: 21 người (HC 3; LT 2; TV 4; Bếp 7 = 2 bếp chính + 5 phụ bếp; BV 5). File **không chứa ngày sinh**, trường này giữ NULL. Không tự sinh chức danh quản lý cho người có thật.
3. Điểm tối thiểu hàng tháng **do người quản lý nhập và lãnh đạo duyệt theo từng người, từng tháng**; bản nguồn chưa quy định số cụ thể. Không lấy ví dụ 80/90/100 làm mục tiêu thật.
4. Dự thảo quy chế nguồn định nghĩa điểm chuẩn D×2, hệ số [1;1,5;2], nghiệm thu [0;0,5;0,7;1], thưởng tối đa 10, phạt tối đa 15, ngưỡng A≥95, B≥80, C<80. **Yêu cầu mới của người dùng** cho phép chỉnh ngưỡng ABC, ví dụ A≥90/B≥80/C<80; đây là ví dụ cấu hình MỚI, không được tự ghi đè mặc định 95/80 nếu chưa được phê duyệt.

## Tiêu chuẩn nghiệm thu phần mềm
Chỉ gọi “hoàn chỉnh” khi có **ứng dụng thật chạy với PostgreSQL**, đăng nhập + RBAC backend, seed import, tạo/ký nhận/giao/duyệt công việc, upload bằng chứng, khiếu nại, tính KPI, cấu hình điểm mục tiêu, phê duyệt tháng, khóa kỳ, in PDF + xuất XLSX/CSV kế toán, dashboard, audit log, kiểm thử tự động và chỉ dẫn triển khai. Bản giao diện giả/JSON tĩnh không đạt.

**Cảnh báo dữ liệu thử:** Không tự tạo tài khoản/ mật khẩu thật của 21 nhân viên. Có thể import hồ sơ người thật dưới trạng thái `NO_ACCOUNT`; quản trị viên cấp tài khoản sau qua luồng kích hoạt an toàn. Demo kỹ thuật bằng user giả hoàn toàn tách khỏi dữ liệu 21 người.
