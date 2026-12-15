# HỢP ĐỒNG REST API (ĐẶC TẢ ĐỂ CLAUDE CODE TRIỂN KHAI)

**Prefix:** `/api/v1`; JSON UTF-8; time ISO-8601 UTC và `month` chuỗi `YYYY-MM`; các giá trị điểm dạng **decimal string**; `X-Request-ID` và tùy chọn `Idempotency-Key` cho POST nhạy cảm. Xác thực session cookie HttpOnly. Lỗi thống nhất:

```json
{"error":{"code":"PERMISSION_DENIED","message":"Anh/chị không có quyền truy cập dữ liệu này.","details":[],"requestId":"req_xxx"}}
```

Mã HTTP: 200/201/204 thành công; 400 đầu vào sai; 401 chưa đăng nhập; 403 không đủ quyền/phạm vi; 404 không tồn tại hoặc không được thấy; 409 xung đột nghiệp vụ/khóa kỳ; 422 vi phạm quy tắc; 429 rate limit. Không trả stack trace/SQL/PII qua API.

## A. Auth / Nhân sự / Bộ phận

| Verb | Endpoint | Scope | Chức năng |
|---|---|---|---|
| POST | `/auth/login` | Public + rate-limit | Xác thực |
| POST | `/auth/logout` | Auth | Hủy session |
| GET | `/auth/me` | Auth | Thông tin user và quyền |
| POST | `/auth/change-password` | Own | Đổi mật khẩu, invalidate session |
| POST | `/auth/request-reset` | Public rate-limit | Yêu cầu reset an toàn (không tiết lộ có user hay không) |
| POST | `/auth/reset-password` | Token một lần | Đổi mật khẩu qua token hết hạn |
| GET/POST | `/admin/users` | Admin | Danh sách/tạo user |
| GET/PATCH/DELETE | `/admin/users/{id}` | Admin | Sửa/vô hiệu hóa, không xóa KPI lịch sử |
| POST | `/admin/users/{id}/roles` | Admin | Gán/hủy role, phạm vi bộ phận |
| POST | `/admin/users/{id}/reset` | Admin | Tạo luồng reset, không gửi mật khẩu rõ |
| GET/POST | `/departments` | Admin write, manager read | Danh sách 5 bộ phận/quản trị |
| GET/POST | `/employees` | Admin write, leader all-read, manager dept-read | Nhân sự |
| GET/PATCH/DELETE | `/employees/{id}` | Theo RBAC | Cập nhật/hủy hoạt động |
| POST | `/admin/import/employees` | Admin | Preview/import CSV, không tự cấp user |

## B. Danh mục / KPI targets / chính sách

| Verb | Endpoint | Scope | Chức năng |
|---|---|---|---|
| GET | `/catalog` | Manager/Leader/Admin all, employee assigned subset | Lọc `department`, `status`, `q`, `page` |
| GET | `/catalog/{code}` | Theo RBAC | Xem mô tả, version, đơn vị, độ khó |
| POST | `/catalog` | Admin | Tạo mã ở DRAFT |
| PATCH | `/catalog/{code}` | Admin | Tạo phiên bản mới, không sửa version cũ |
| DELETE | `/catalog/{code}` | Admin | Soft archive nếu đã dùng |
| POST | `/catalog/{code}/submit` | Admin/Manager đề nghị | Trình duyệt |
| POST | `/catalog/{code}/approve` | Leader/Admin | Duyệt phiên bản, `effectiveMonth` |
| POST | `/catalog/import` | Admin | Preview/import 64 mã idempotent |
| GET/POST | `/kpi/policies` | Leader/Admin | Đọc, tạo bản nháp; chỉ duyệt có quyền |
| POST | `/kpi/policies/{id}/approve` | Leader/Admin | Kiểm tra ABC liên tục, version và hiệu lực |
| GET/POST | `/kpi/target-defaults` | Admin/Leader | Mặc định theo bộ phận/vị trí |
| GET | `/kpi/targets?month=YYYY-MM` | Manager dept, Leader all, Admin | Bảng mục tiêu nhân viên |
| PUT | `/kpi/targets/{employeeId}/{month}` | Manager đề nghị/Leader+Admin duyệt | Override T, reason, version |
| POST | `/kpi/targets/{id}/approve` | Leader/Admin | Chốt T cho người-tháng |

## C. Kế hoạch tuần, nhiệm vụ, bằng chứng, nghiệm thu

| Verb | Endpoint | Scope | Chức năng |
|---|---|---|---|
| GET/POST | `/work-plans` | Manager dept, Leader/Admin | Danh sách/tạo kế hoạch tuần |
| GET/PATCH | `/work-plans/{id}` | Manager dept, Leader/Admin | Xem/sửa trước công bố |
| POST | `/work-plans/{id}/publish` | Manager dept, Leader/Admin | Công bố, snapshot điểm, audit |
| POST | `/work-plans/{id}/clone` | Manager dept | Copy chỉ phần giao việc, không copy điểm nghiệm thu |
| GET/POST | `/tasks` | Manager dept, Leader/Admin; employee own-get | List/giao nhiệm vụ |
| GET/PATCH/DELETE | `/tasks/{id}` | Theo RBAC | Chi tiết/sửa/hủy (soft) |
| POST | `/tasks/{id}/assignments` | Manager dept | Gán người/share; tổng phải bằng 1 |
| GET | `/me/tasks` | Employee | Việc cá nhân, lọc tuần/tháng |
| POST | `/me/tasks/{assignmentId}/acknowledge` | Employee owner | Xác nhận đã đọc |
| POST | `/me/tasks/{assignmentId}/progress` | Employee owner | Tiến độ/trạng thái, ghi log |
| POST | `/me/tasks/{assignmentId}/submit` | Employee owner | Nộp kết quả và đề nghị nghiệm thu |
| POST | `/evidence/upload-intent` | Employee owner / manager scope | Kiểm soát file; trả private upload URL nếu hợp lệ |
| POST | `/evidence/complete` | Chủ sở hữu | Đính kết tệp vào nhiệm vụ với kiểm tra loại/tệp |
| GET | `/evidence/{id}/download` | Owner/manager dept/leader/admin | Xác thực trước tải |
| GET | `/reviews/queue` | Manager dept | Danh sách chờ nghiệm thu |
| POST | `/reviews/{assignmentId}` | Manager dept/leader | `rate`, `comment`, `decision` |
| POST | `/reviews/{id}/return` | Manager dept | Yêu cầu bổ sung, reason |

### Ví dụ yêu cầu giao việc
```json
{
  "departmentCode":"HC",
  "workWeekStart":"2027-01-04",
  "jobCode":"SK.02",
  "title":"Xây dựng kịch bản cho sự kiện nội bộ",
  "expectedOutput":"Kịch bản được phê duyệt",
  "unitQuantity":"1",
  "scaleFactor":"1.5",
  "scaleReason":"Nhiều phân đoạn, đã duyệt",
  "startAt":"2027-01-04T08:00:00+07:00",
  "dueAt":"2027-01-08T17:00:00+07:00",
  "performanceMonth":"2027-01",
  "assignees":[{"employeeId":"uuid-nv-demo","allocationShare":"1.0"}]
}
```

Phản hồi preview (chỉ minh họa, không tự gán việc cho người thật):
```json
{
  "id":"uuid-task",
  "status":"CHUA_THUC_HIEN",
  "jobSnapshot":{"code":"SK.02","complexity":4,"basePoints":"8.00","unit":"Kịch bản/sự kiện"},
  "totalAssignedPoints":"12.00",
  "assignments":[{"employeeId":"uuid-nv-demo","assignedPoints":"12.00"}]
}
```

### Ví dụ nghiệm thu
```json
{"rate":"0.70","decision":"ACCEPT","comment":"Đã hoàn thành, cần cải thiện phần phân bổ thời lượng."}
```
Trả điểm đạt `8.40` theo gói ví dụ 12 điểm; response phải lưu review ID/time và user duyệt.

## D. Khiếu nại, ngoại lệ, tổng hợp tháng, báo cáo

| Verb | Endpoint | Scope | Chức năng |
|---|---|---|---|
| GET/POST | `/appeals` | Employee own create/read; manager dept; leader all | Khiếu nại theo review/KPI |
| GET/PATCH | `/appeals/{id}` | Owner read; manager respond; leader decide | Trạng thái, ghi lý do |
| POST | `/appeals/{id}/escalate` | Employee owner | Chuyển cấp nếu chưa giải quyết |
| POST | `/appeals/{id}/decide` | Leader/Admin | Quyết định cuối, reason |
| GET/POST | `/exceptions` | Manager propose; leader all | Ngoại lệ thiếu việc/nghỉ hợp lệ |
| POST | `/exceptions/{id}/decide` | Leader/Admin | Lưu kết quả duyệt, điều chỉnh chỉ qua bản mới |
| GET/POST | `/adjustments` | Manager đề nghị; leader phê duyệt | Thưởng/phạt có căn cứ |
| POST | `/adjustments/{id}/approve` | Leader/Admin | Chốt điều chỉnh, kiểm tra cap |
| GET | `/monthly/previews?departmentId=&month=` | Manager dept; leader all | KPI dự kiến + blocker list |
| POST | `/monthly/reports` | Manager dept | Lập bản đề nghị cuối tháng |
| POST | `/monthly/reports/{id}/submit` | Manager dept | Gửi phê duyệt |
| POST | `/monthly/reports/{id}/return` | Leader/Admin | Trả lại với lý do |
| POST | `/monthly/reports/{id}/approve-lock` | Leader/Admin | Transaction: kiểm tra + snapshot + khóa |
| POST | `/monthly/reports/{id}/revision` | Leader/Admin | Lập phiên bản điều chỉnh sau khóa |
| GET | `/monthly/reports/{id}` | Manager dept, leader all, admin | Xem bản đề nghị hoặc khóa |
| GET | `/monthly/reports/{id}/export?format=pdf|xlsx|csv` | Leader/Admin, manager dept bản khóa | Tạo file chứa checksum/mã phiên bản |
| GET | `/dashboard/summary` | Theo RBAC | KPI, tình trạng công việc theo phạm vi |
| GET | `/dashboard/monthly-trend` | Theo RBAC | Xu hướng nhiều kỳ (không bộc lộ dữ liệu ngoài scope) |
| GET | `/audit-events` | Leader/Admin | Truy vết thay đổi theo quyền |
| GET | `/notifications` | Own | Thông báo theo user |

## E. Kiểm tra trước `approve-lock`

Response ví dụ khi không đủ điều kiện:
```json
{
  "error": {
    "code":"MONTH_NOT_READY",
    "message":"Chưa thể phê duyệt KPI chính thức",
    "details":[
      {"employeeCode":"NV-DEMO-001","reason":"TARGET_NOT_APPROVED"},
      {"employeeCode":"NV-DEMO-001","reason":"OPEN_APPEAL"},
      {"departmentCode":"LT","reason":"UNAPPROVED_CATALOG_JOB"}
    ]
  }
}
```

**Không trả bản báo cáo chính thức** cho trạng thái chưa `LOCKED`. Có thể cho in “BẢN NHÁP — KHÔNG DÙNG TÍNH LƯƠNG”, nhưng endpoint kế toán phải từ report `LOCKED` có `reportVersion` và `hash`.

## F. Tiêu chuẩn API và tích hợp
- Phân trang `page`, `pageSize<=100`; filter dạng query; giới hạn export lớn, xử lý có hàng đợi nếu cần.
- DTO validation ở server, giao dịch có compare-and-swap `expectedVersion`; 409 khi request cũ.
- Error `UNAPPROVED_JOB`, `UNAPPROVED_TARGET`, `DEPARTMENT_SCOPE_DENIED`, `INVALID_ALLOCATION`, `PERIOD_LOCKED`, `OPEN_APPEAL`, `MONTH_NOT_READY`, `DUPLICATE_SHIFT_ASSIGNMENT`, `UNAPPROVED_POLICY`, `EVIDENCE_ACCESS_DENIED`.
- `Idempotency-Key` cho POST công bố kế hoạch, import seed, approve-lock/export; cùng key + payload khác phải trả 409.
- Không upload tệp dạng base64 trong body chính nếu vượt ngưỡng; upload pre-signed/private và xác minh lại tệp sau upload.
