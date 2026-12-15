# ĐẶC TẢ UI/UX — TIẾNG VIỆT, RESPONSIVE, DỮ LIỆU THẬT

## A. Design system
- Desktop: sidebar thu gọn, topbar tìm kiếm nhanh/bộ phận/kỳ; bảng có lọc, sắp xếp, phân trang; modal chỉ dành thao tác ngắn, form phức tạp là trang riêng.
- Mobile: nhân viên ưu tiên **Việc của tôi**, thao tác một tay, tải ảnh/tệp trực tiếp; dashboard dạng thẻ; không ép bảng rộng trên điện thoại.
- Màu trạng thái nhất quán: chờ, đang làm, chờ nghiệm thu, hoàn thành, bị trả lại, cảnh báo, khóa; không chỉ phân biệt bằng màu (có nhãn chữ + icon).
- Trường số chuẩn: điểm hiển thị 2 chữ số sau dấu phẩy; lưu DECIMAL chính xác. Ngày giờ hiển thị Asia/Ho_Chi_Minh. Danh sách tên nhân sự và thông tin riêng không hiển thị ngoài quyền.
- Nút `Xóa` với danh mục/user đã sử dụng phải ghi rõ là **Ngừng sử dụng** thay vì xóa hẳn; không có thao tác destructive mơ hồ.

## B. Danh sách màn hình và trường chi tiết

| Mã | Route dự kiến | Người dùng | Thành phần / hành động |
|---|---|---|---|
| UI-01 | `/login` | Tất cả | Email/tên đăng nhập, mật khẩu, báo lỗi an toàn, quên mật khẩu theo quy trình quản trị |
| UI-02 | `/dashboard` | Tất cả | KPI tổng quan theo scope, việc chậm, việc chờ nghiệm thu, xu hướng; drill-down |
| UI-03 | `/my/tasks` | Nhân viên | Tuần/tháng, deadline, mức ưu tiên, tiến độ, trạng thái, điểm dự kiến, lọc |
| UI-04 | `/my/tasks/:id` | Nhân viên | Nhiệm vụ + checklist + bằng chứng + nhật ký + nút “Đề nghị hoàn thành” |
| UI-05 | `/my/kpi` | Nhân viên | Mục tiêu tháng, điểm đã duyệt, tạm tính, khung ABC, khoản điều chỉnh, lý do khóa/chưa khóa |
| UI-06 | `/my/appeals` | Nhân viên | Mã khiếu nại, đối tượng khiếu nại, lý do, tệp, phản hồi, trạng thái |
| UI-07 | `/work-plans` | Phụ trách | Danh sách tuần ISO theo bộ phận, tạo/copy tuần, tình trạng công bố, số việc/điểm |
| UI-08 | `/work-plans/:id` | Phụ trách | Ma trận người × ngày/công việc, cảnh báo thiếu T/trùng ca/quá tải; công bố |
| UI-09 | `/tasks/new` | Phụ trách | Chọn mã, bộ phận, mô tả, tuần, hạn, U, Q, kỳ ghi điểm, phân bổ, tính preview |
| UI-10 | `/tasks/:id` | Phụ trách | Timeline, phân công, nhận xét, đổi hạn có lý do, nghiệm thu 100/70/50/0 |
| UI-11 | `/reviews/queue` | Phụ trách | Danh sách chờ nghiệm thu của bộ phận; lọc trễ và phân công |
| UI-12 | `/monthly/department` | Phụ trách | Bộ phận/tháng, bảng điểm người, T, % KPI, ABC dự kiến, ngoại lệ, gửi duyệt |
| UI-13 | `/monthly/approval` | Lãnh đạo | Tổng hợp 5 bộ phận, kỳ, blocking checklist, phê duyệt/trả lại/khóa |
| UI-14 | `/monthly/reports/:id` | Lãnh đạo/Phụ trách | Snapshot, phiên bản, in PDF/xuất XLSX/CSV (chỉ bản khóa chính thức) |
| UI-15 | `/exceptions` | Lãnh đạo | Danh sách thiếu việc/nghỉ hợp lệ/điều chỉnh, căn cứ, quyết định |
| UI-16 | `/appeals/manage` | Phụ trách/Lãnh đạo | Phản hồi, điều chỉnh có log, escalation, kết quả cuối |
| UI-17 | `/admin/departments` | Admin | 5 bộ phận, nhóm chức danh, trạng thái, phân quyền phụ trách |
| UI-18 | `/admin/employees` | Admin/Lãnh đạo | Mã, họ tên, ngày sinh (có thể trống), SĐT, email, chức danh, bộ phận, trạng thái |
| UI-19 | `/admin/users` | Admin | Tạo/kích hoạt/khóa user, gán nhân viên, role, reset password, lịch sử |
| UI-20 | `/catalog` | Phụ trách/Lãnh đạo/Admin | Đủ 64 mã, lọc theo 5 nhóm/nhóm con, tên, D, điểm, đơn vị, trạng thái duyệt |
| UI-21 | `/catalog/:id` | Phụ trách (xem), Lãnh đạo/Admin (sửa duyệt) | Mô tả chi tiết, bằng chứng, loại trừ, lịch sử phiên bản, duyệt/ngừng dùng |
| UI-22 | `/admin/kpi-settings` | Admin/Lãnh đạo | Điểm quy đổi D×2, R, Q, giới hạn thưởng/phạt, ngưỡng ABC/version |
| UI-23 | `/admin/kpi-targets` | Phụ trách đề nghị, Lãnh đạo duyệt | Lưới 21 người×tháng, mặc định nhóm/vị trí, override, chú thích, trạng thái duyệt |
| UI-24 | `/history` | Theo scope | Lịch sử việc tuần/tháng/nghiệm thu/đổi hạn/đổi điểm |
| UI-25 | `/admin/audit-log` | Admin/Lãnh đạo | Bộ lọc người, loại thao tác, đối tượng, before-after, IP (ẩn thông tin nhạy cảm) |
| UI-26 | `/settings/profile` | Tất cả | Xem hồ sơ, đổi mật khẩu, bảo mật phiên đăng nhập |
| UI-27 | `/setup/checklist` | Admin/Lãnh đạo | Checklist trước chạy thử: 38 mã, 21 T, manager/leader, kỳ pilot, quy tắc ngưỡng và bất thường |

## C. Trường form quan trọng

### 1) Tạo/giao công việc (`UI-09`)
`department_id` (từ scope), `work_week_start` ISO, `work_code` có hiệu lực, `catalog_version_id` hidden snapshot, `task_title` (mặc định theo danh mục, có thể bổ sung chi tiết), `expected_deliverable`, `acceptance_checklist`, `assignees[]`, `allocation_share[]`, `start_date`, `due_at`, `performance_month`, `unit_quantity U`, `scale_factor Q`, `scale_reason_if_Q>1`, `priority`, `area_or_shift_scope`, `evidence_required`, `manager_notes`.

**Preview cứng:** D×2, U, Q, điểm gói, điểm từng người. Không cho Save nếu tổng share !=1, U<=0, phạm vi người sai bộ phận, Q không hợp lệ, code chưa duyệt hoặc due_date<start_date.

### 2) Nghiệm thu (`UI-10/11`)
`progress_summary`, `files[]`, `submitted_at`, `review_rate R` chọn 0/50/70/100, `quality_comment` bắt buộc nếu R<100, `reviewer_id`, `reviewed_at`, `calculated_awarded_points`, nút Trả lại / Xác nhận. Chỉ người có vai trò và phạm vi mới thấy công cụ nghiệm thu.

### 3) Cấu hình ngưỡng (`UI-22`)
`policy_name`, `effective_from_month`, `A_min`, `B_min`, `bonus_max`, `penalty_max`, `acceptance_rates`, `scale_factors`, `status=DRAFT/PROPOSED/APPROVED`, `approver`. UI render trực quan: A `[A_min, ∞)`, B `[B_min,A_min)`, C `[0,B_min)`. Khi nhập `A_min=90`, `B_min=80`, preview điểm 80/89.99/90/105.

### 4) Bảng tháng (`UI-12/13/14`)
Cột: STT, Mã NV, Họ tên, Bộ phận, Chức danh, Mục tiêu T, Điểm giao G, Điểm nghiệm thu A, Tỷ lệ thô A/T, Điểm cộng, Điểm trừ, KPI cuối, Xếp loại, Ngoại lệ, Khiếu nại, Trạng thái, Người/Ngày duyệt. Footer: tổng nhân sự, số chưa đủ điều kiện, A/B/C. Nút Export disabled khi chưa `LOCKED`.

## D. Phản hồi màn hình/empty state
- Thiếu T: “Chưa thiết lập/duyệt điểm tối thiểu tháng [YYYY-MM]. Liên hệ người quản lý.” Không hiển thị 0% KPI mặc định.
- Mã chờ duyệt: badge màu hổ phách “Chưa được áp dụng tính KPI”; disable lựa chọn trong giao việc chính thức; cho xem mô tả.
- Chờ nghiệm thu: hiển thị điểm dự kiến (không phải điểm đạt), hướng dẫn nhân viên chờ phản hồi.
- Khiếu nại mở: cảnh báo “Chưa thể khóa KPI tháng; còn [n] phản hồi chưa xử lý.”
- Trên mobile, thao tác tải tệp có giới hạn và thông báo không bắt buộc ảnh đối với mã không cần chứng cứ; manager có quyền yêu cầu checklist/biên bản phù hợp.
