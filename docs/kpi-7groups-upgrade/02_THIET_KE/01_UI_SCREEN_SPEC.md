# THIẾT KẾ MÀN HÌNH VÀ HÀNH VI – WEB RESPONSIVE
**Mỗi màn hình = route logical, không ép framework; dùng URL cấu trúc repo thật sau audit.**

| ID | Vai trò | Màn hình | Thành phần chính | Thao tác / quy tắc |
|---|---|---|---|---|
| UI-01 | all | Đăng nhập/tài khoản | SSO nếu có, local login, MFA ưu tiên cho approval | Khóa user, revoke sessions, không dùng shared account |
| UI-02 | employee | Trang hôm nay | Công việc hôm nay, deadline, cảnh báo ưu tiên, nhắc xác nhận | Tối ưu mobile, không lộ KPI peer |
| UI-03 | employee/head | Lịch tuần 3 vùng | Chuyển tiếp / Theo kế hoạch / Phát sinh | Không nhân task khi carryover |
| UI-04 | HC/NS/LX/head | Đề xuất kế hoạch | Catalog search, deliverable, deadline, scale evidence | Approve head trước điểm |
| UI-05 | 4 recurring groups/head | Lịch nhiệm vụ định kỳ | Shift/weekly generated drafts, exceptions | Không auto điểm trước nghiệm thu |
| UI-06 | employee | Chi tiết nhiệm vụ | mã/version, points preview, priority, checklist, proof, timeline | Nhân viên cập nhật, không tự chấm điểm |
| UI-07 | employee | Nộp kết quả | files/link/note + criteria result | Validate; idempotent submit |
| UI-08 | head | Hàng đợi nghiệm thu | tabs waiting/returned/urgent, evidence + criteria | 100/70/50/0; override reason; no self-accept |
| UI-09 | head | Điều phối tải việc | assigned pool vs target, deadline overlap, load flags | Transfer/reprioritize with decisions |
| UI-10 | head/leader | KPI Dashboard | 7 group cards → employee → week zones → month | EARNED/pending/forecast distinct; temporary vs official |
| UI-11 | employee | KPI cá nhân | Earned/Target, % đạt, accepted tasks, disputes | Không thấy điểm người khác |
| UI-12 | head/leader | Catalog & version | Diff version, criteria, effective month, approval | Draft/Active/Retired; no delete source historical |
| UI-13 | head/leader | Chỉ tiêu & ngưỡng ABC | group/personal target versions, proposals, approvals | effective dates; cannot overwrite prior official |
| UI-14 | head/leader | Quản lý ca | Rota, shifts, replacements, overlap | Must preserve old assignments |
| UI-15 | guard | Bàn giao ca | 2 confirmations, checklist, exceptions | Mobile quick actions |
| UI-16 | driver/head | Lịch xe & booking | vehicle calendar, overlap, blocked state, exception | Exact conflict blocked |
| UI-17 | driver | Chuyến đi & xe | departure/arrival, odo, safety, incident | Never require input while driving |
| UI-18 | head | Kiểm tra chất lượng | inspection sampling, findings/remediation | Inspector no auto edit KPI |
| UI-19 | head/leader | Chốt tháng | blockers, reconciliation, signature approval | Locked only when valid |
| UI-20 | accountant | Báo cáo KPI chính thức | version history, download PDF/Excel, acknowledgment | No draft/personal evidence |
| UI-21 | head/leader | Yêu cầu điều chỉnh KPI | before/after delta, justification, attachments | post-lock leadership required |
| UI-22 | IT/head | Nhập Excel | mapping/preview/validation, confirm, import history | No overwrite accepted tasks |
| UI-23 | all | Thông báo | filters, sent/read/confirmed | Urgent priority + anti-spam |
| UI-24 | IT | Hệ thống/bảo mật | users, sessions, audit, backup logs | IT no implicit KPI approval |

## Các component cần thiết
`TaskCard{code,priority,status,assignedPointPool,dueAt,owner,weekZone}`; `AcceptanceForm{criteria,critical,evidence,grade,reason}`; `ScoreBadge{earned,assigned,target,provisional}`; `ReportVersionSelector`; `AuditTimeline`; `VehicleConflictBanner`; `ShiftHandoverSignatures`.

## UX rules
Employee mobile primary action trong 1–3 taps (mục tiêu thiết kế, không khẳng định đo được); auto-save draft input; hiển thị lỗi validator tại field, trạng thái pending rõ; timezone Asia/Ho_Chi_Minh (thuộc UTC+7); display date/time explicit; chặn submit không có authority server-side; keyboard and touch friendly, no dark pattern. Head dashboard desktop dense nhưng readable; dùng loading/empty/error states thật.
