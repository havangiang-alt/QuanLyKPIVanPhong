# BÁO CÁO, DASHBOARD VÀ ĐỐI SOÁT
Dashboard Head: 7 nhóm → nhân viên → tuần 3 vùng; tháng hiện Earned, approved target, achievement%, provisional ABC, accepted vs assigned pool, pending tasks, carryover, near due, capacity signals. Dự báo 3 kịch bản thận trọng gồm earned only / earned+pending probable / earned+expected recurring, tất cả gắn **DỰ BÁO**, không là kết quả chính thức.

Monthly official report: header company/group/month/version, snapshot timestamp, policy version; dòng employee_id+group period+target, earned, ratio, grade/NOT_EVALUATED, late/dispute remarks, head verifier, leader approver; dấu vết nguồn đến task acceptance và ledger. Tổng số liệu dựa trên ledger approved, không dựa UI-side calculations. Báo cáo riêng từng nhóm hoặc consolidated theo permission; Kế toán chỉ summary phù hợp, không đính kèm evidence của nhân viên.

Version compare: V2 vs V1: employee, old/new score,target,ratio,classification, reason, approver, affected data, delivery and accountant status. V1 bất biến và có thể tải lại. Mỗi version accountant phải xác nhận độc lập; nếu V1 already processed, flag potential payroll reconciliation cho kế toán, không tự sửa lương.

Audit/report QA: Reconcile Σ accepted ledger vs displayed month summary; absence excluded performance averages; transfer two slices but one employee identity; raw thresholds compare unrounded Decimal; point total not automatically capped at 100%.
