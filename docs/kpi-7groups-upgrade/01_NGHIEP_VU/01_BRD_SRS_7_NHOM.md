# BRD / SRS HỢP NHẤT CHO WEBAPP 7 NHÓM
## 1. Bài toán
Trưởng phòng Hành chính quản lý 7 nhóm Hành chính (HC), Nhân sự (NS), Lái xe (LX), Lễ tân (LT), Tạp vụ (TV), Bảo vệ (BV), Nhà bếp (NB). Hệ thống giao việc theo tuần, giao các nhiệm vụ định kỳ/phát sinh, đo kết quả bằng sản phẩm được nghiệm thu, tổng hợp điểm cá nhân theo tháng và phê duyệt bản báo cáo gửi Kế toán. Tách công việc thực tế khỏi chức danh/đầu mục chung chung. Mọi điểm đều có nguồn gốc nhiệm vụ và bằng chứng.

## 2. Phạm vi MVP đã thống nhất
- IAM cá nhân, đăng nhập doanh nghiệp nếu có hoặc nội bộ, quyền server + audit.
- Danh mục từng nhóm: code, version, độ khó 1..5, base=D×2, hệ số 1/1.5/2, tiêu chí trọng yếu, outcome, evidence, hiệu lực/phê duyệt.
- Kế hoạch tuần 3 vùng Chuyển tiếp / Theo kế hoạch / Phát sinh; nhân viên HC/NS/LX đề xuất, 4 nhóm còn lại tự sinh nháp theo lịch ca/chu kỳ để trưởng phòng duyệt; người đã làm trước duyệt chưa được cộng điểm.
- Giao task, phân công owner và contributors, kiểm tra tải việc, yêu cầu hỗ trợ nhóm khác, ưu tiên 4 mức, đổi deadline có quyền/audit.
- Tiến độ, upload minh chứng, submission, chất lượng nghiệm thu 100/70/50/0; yêu cầu sửa, nghiệm thu lại theo thời hạn; xử lý chậm không trừ trùng.
- Ca làm việc, bàn giao 2 bên (đặc biệt Bảo vệ); lịch xe, booking, trip journal, checklist an toàn, chặn xe không đủ điều kiện; cảnh báo hạn giấy tờ/bảo dưỡng.
- Chỉ tiêu cá nhân versioned, phép ngoại lệ điều chỉnh mục tiêu, theo dõi dự báo; A/B/C cấu hình lãnh đạo duyệt, điểm >100% không cap.
- Trưởng phòng đối soát báo cáo → lãnh đạo duyệt → khóa & xuất version chính thức → kế toán nhận/chuyển trạng thái; V2+ chỉ qua quyết định lãnh đạo.
- Mobile employee UX và desktop manager dashboard; center notification, backup/restore, Excel import có validate.

## 3. Ngoài phạm vi MVP
Không tính lương, không chi trả tiền thưởng, không lập hồ sơ y tế, không mặc định kết nối BHXH; phân tích/AI đề xuất nâng cao và workflow cải tiến đầy đủ sau MVP. Chức năng kiểm tra chất lượng tối thiểu để nghiệm thu vẫn bắt buộc; phát triển dashboard phân tích xu hướng nâng cao sau.

## 4. Tác nhân
Employee; HC Head; Leadership; Accountant; IT admin; inspector được head ủy quyền theo nhiệm vụ (KHÔNG có quyền tự sửa KPI người khác). Driver/guard/kitchen/reception/cleaner/HR là employees với group-specific capabilities; actor khác không mặc nhiên có quyền sửa điểm.

## 5. Use cases và tiêu chí chính
UC-01 Tạo kế hoạch tuần, duyệt và phát sinh: không task accepted trước approved; hồi tố trong tuần theo quy định; nhập sau lock phải lãnh đạo.
UC-02 Nhiệm vụ kéo dài nhiều tuần: 1 task ID, 1 điểm gốc; theo dõi tại vùng chuyển tiếp tuần sau; không nhân bản để cộng điểm.
UC-03 Gói nhóm: total pool chia shares tổng <=100%, final point per assigned deliverable; không cho tổng điểm vượt tổng quỹ nếu không có thay đổi quỹ hợp lệ.
UC-04 Chấp nhận task: evidence+criteria, 100/70/50/0, reviewer note, reason override, critical criteria block 100, late impact recorded.
UC-05 Overload: employee flag, head điều phối, lưu before/after; urgent task chỉ thay đổi lịch khi phê duyệt.
UC-06 Giao lịch xe: ngăn overlap xe thực sự, buffer có ngoại lệ head; an toàn/giấy tờ hết hạn chặn xuất chuyến.
UC-07 Bảo vệ: bàn giao ca hai bên có checklist/time và ngoại lệ; người không trực không được hoàn thành thay người.
UC-08 Báo cáo tháng: điểm tổng thực tế, mục tiêu, %, hạng tạm; không hạng chính thức nếu blockers; phát hành chính thức và accountant acknowledgement.
UC-09 Thuyên chuyển/nghỉ: phân kỳ mục tiêu theo thời gian hợp lệ, task phân bổ/đóng hợp lệ, không mất hồ sơ audit.
UC-10 Danh mục version: dự thảo → lãnh đạo duyệt → hiệu lực, snapshot trên task; version cũ không tự tính lại.

## 6. Chỉ số pilot
Tỷ lệ task có tiêu chí đủ trước duyệt, tỷ lệ completion đúng hạn, % task có kết quả nghiệm thu hợp lệ, tỷ lệ cảnh báo lệch tải, số lỗi điểm/IDOR/booking 0 P0, mức dùng app theo nhóm. Ngưỡng go-live cụ thể được lãnh đạo phê duyệt; không bịa % mục tiêu.
