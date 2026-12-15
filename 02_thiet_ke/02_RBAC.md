# MA TRẬN PHÂN QUYỀN VÀ PHẠM VI DỮ LIỆU

**Ký hiệu:** C = tạo, R = xem, U = cập nhật, A = duyệt, E = xuất, X = vô hiệu hóa; `own` dữ liệu của mình, `dept` bộ phận được phân công, `all` toàn công ty, `config` cấu hình. Role được kiểm tra trong backend ở từng endpoint + từng object.

| Tài nguyên / hành động | Employee | Department Manager | Company Leader | System Admin |
|---|---|---|---|---|
| Danh mục 64 mã công việc | R mã đang gắn với mình (xem mô tả) | R all; gửi đề xuất chỉnh | R all; A phiên bản | CRUDX all, duyệt theo quyền |
| 5 nhóm và nhóm con | R tên nhóm liên quan | R all | R all | CRUDX all |
| Hồ sơ cá nhân | R own, U thông tin liên hệ (nếu mở) | R dept, sửa trường nghiệp vụ được phân quyền | R all | CRUDX all |
| User, mật khẩu, role | Đổi mật khẩu own | Không cấp quyền hệ thống | R quyền phân công | C/R/U/X all, reset mật khẩu |
| Danh sách nhân viên | Chỉ own | R dept | R all | CRUDX all |
| Mục tiêu KPI cá nhân/tháng | R own khi đã công bố | C/U đề xuất dept, R dept | A/điều chỉnh all | CRUD all + audit |
| Ngưỡng ABC/điểm chuẩn | R chính sách được công bố của mình | R all; đề xuất | A all | CRUD all, ban hành phiên bản |
| Kế hoạch tuần | R own | CRUD dept | R all, override hợp lệ | CRUD all |
| Giao việc / thay đổi deadline | R own, cập nhật tiến độ own | CRUD dept | R all, điều chỉnh ngoại lệ | CRUD all |
| Bằng chứng file | C/R own | R dept tương ứng | R all | R all theo mục đích quản trị |
| Nghiệm thu điểm | Chỉ xem own; khiếu nại | C/U quyết định dept | R all/duyệt hiệu chỉnh ngoại lệ | Quản trị all có audit |
| Khiếu nại | C/R own | R/phản hồi dept | R/A all | R/A all + audit |
| Thưởng/phạt | R own đã công bố | Đề nghị dept | A/điều chỉnh all | CRUD all + audit |
| Báo cáo KPI tháng | R own | R/C đề nghị dept | R/A/E all | R/A/E all |
| Khóa kỳ và xuất kế toán | Không | Không phát hành trước duyệt; chỉ preview dept | A/khóa/E all | Thao tác kỹ thuật all có audit |
| Dashboard | Own | Dept | All | All |
| Audit log | Nhật ký thay đổi của chính mình khi phù hợp | R dept trong phạm vi | R all | R all |

## Điều kiện cứng

1. `DepartmentManager` bắt buộc có ít nhất một `department_scope`, ví dụ [`LT`, `TV`]. Họ được **đọc danh mục 64 mã** nhưng **không** tự động được xem nhân viên/kết quả của các bộ phận khác. API lọc danh mục riêng, dữ liệu cá nhân riêng.
2. `Employee` là người được gắn `employee_id` của session; tuyệt đối không nhận quyền chỉ vì request chứa `employeeId` tùy ý. `GET /me/*` an toàn; `GET /employees/:id/*` chỉ dành scope phù hợp.
3. `CompanyLeader` có xem toàn hệ thống, nhưng các thay đổi KPI đã chốt buộc `reason`, `approval_id`, tạo phiên bản/snapshot thay thế.
4. `SystemAdmin` có full quyền theo yêu cầu chủ doanh nghiệp; tất cả thao tác nhạy cảm vẫn ghi log và xác nhận lại. Tài khoản admin không được tự tạo dữ liệu “đã duyệt” từ seed draft.
5. Vai trò hiện hành và bộ phận phụ trách được lưu **theo thời hạn hiệu lực**; thay chức vụ không thay người nghiệm thu cũ/điểm cũ. Ngăn user tự đổi roles, reset password hoặc tự duyệt KPI của mình nếu không có vai trò hợp lệ.
6. Không bao giờ dùng dữ liệu cá nhân thật trong email thông báo chưa bảo mật; log hệ thống không in SĐT, token, mật khẩu hoặc đường dẫn truy cập tệp vĩnh viễn.

## Ví dụ kiểm tra API

- User LT có `EMPLOYEE` và employee NV004: `GET /api/tasks?employeeId=NV005` phải trả 403 hoặc chỉ dữ liệu NV004 theo API thiết kế; không rò rỉ NV005.
- Manager LT có `department_scope=['LT']`: `GET /api/department/BV/monthly` → 403; `GET /api/catalog` → danh mục 64 mã (không chứa hồ sơ nhân sự).
- Lãnh đạo xem KPI BV/HC đều 200, nhưng việc duyệt KPI vẫn kiểm tra hồ sơ đã đủ điều kiện.
- Admin khoá user có KPI lịch sử: profile chuyển INACTIVE; báo cáo tháng cũ vẫn truy xuất bình thường.
- File bằng chứng của nhân viên A: người không thuộc sở hữu/scope cố gắng dùng URL download trực tiếp → 403, không phải 302 tới URL công khai.
