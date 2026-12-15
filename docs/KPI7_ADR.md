# Các quyết định kỹ thuật khi nâng cấp lên 7 nhóm

Ngày 15/12/2026. Cột "Cần xác nhận" đánh dấu nội dung công ty nên xem lại; phần mềm chạy được trong khi chờ.

| # | Quyết định | Lý do | Cần xác nhận |
|---|---|---|---|
| 1 | Nâng cấp tại chỗ, giữ Next.js, Drizzle, PostgreSQL | Kiến trúc hiện có đã có phiên bản bất biến, snapshot điểm, khóa kỳ; không có lý do kỹ thuật để viết lại | |
| 2 | Hai chế độ tính điểm cùng tồn tại, chọn theo chính sách hiệu lực của tháng: `LEGACY_5` và `KPI7` | Kỳ cũ giữ đúng kết quả cũ; kỳ mới không trộn công thức | |
| 3 | Công tắc chạy thử là việc lãnh đạo duyệt chính sách `KPI7` cho một tháng. Không cho duyệt nếu từ tháng đó đã có việc giao theo quy chế cũ. Không cho duyệt mới quy chế cũ | Tránh một tháng có hai cách tính | |
| 4 | 26 mã từng coi là "đã chốt" chỉ dùng cho kỳ cũ. Kỳ mới chỉ nhận phiên bản được lãnh đạo duyệt trong phần mềm | Hồ sơ ghi rõ 88 mã đều là danh sách cần kiểm định | |
| 5 | Mã chưa có ngưỡng hệ số được duyệt thì chỉ dùng hệ số 1 | OPEN-03 chưa có số liệu; thiếu ngưỡng thì chặn thay vì tự đặt | |
| 6 | U luôn bằng 1 ở chế độ mới, có ràng buộc trong CSDL | MIG-03, MIG-04 | |
| 7 | Tổng tỷ phần phải đúng 100% | SRS ghi ≤ 1, rulebook ghi = 1; chọn mức chặt để không thất lạc điểm | |
| 8 | Sổ điểm ghi chênh lệch (`task_score_ledger`), không sửa, không xóa. Khóa kỳ bị chặn nếu tổng sổ khác tổng nghiệm thu | Chống cộng trùng và phát hiện sai lệch | |
| 9 | Tự nghiệm thu chỉ khi đủ: lãnh đạo duyệt thời hạn, mã cho phép, việc sinh từ mẫu định kỳ, nhân viên **đã nộp kết quả đúng hạn**, không có lỗi ghi nhận, chưa từng bị trả lại | Hồ sơ không nói rõ có cần nộp kết quả hay không; chọn cách chặt hơn | Có |
| 10 | Nộp muộn chỉ được ghi nhận, không tự trừ điểm | OPEN-06 chưa duyệt mức và thứ tự trừ 10/20/30% | Có |
| 11 | Trần điểm cộng/trừ mặc định 0; đề xuất điểm cộng/trừ bị từ chối | Rulebook mục III, OPEN-09 | |
| 12 | Giao ít việc hơn mục tiêu chỉ cảnh báo, không chặn chốt kỳ ở chế độ mới | Danh sách điều kiện chặn trong rulebook mục VI không có mục này | Có |
| 13 | Quản trị (IT) không duyệt và không xem điểm, việc, mục tiêu. Vẫn quản lý tài khoản, hồ sơ nhân sự, nhập danh mục dự thảo | Ma trận quyền mới. Đây là **thu hẹp quyền** so với bản cũ | |
| 14 | Vai trò mới Trưởng phòng Hành chính tự có phạm vi mọi nhóm đang hoạt động. Giữ vai trò Phụ trách bộ phận để ủy quyền từng nhóm | Không phá quyền cũ | Có |
| 15 | Kỳ tháng thuộc nhóm của nhân viên vào **ngày cuối tháng**. Chuyển nhóm giữa tháng: một kết quả, kèm phần tách theo nhóm | Tránh một người hai xếp loại; hồ sơ chỉ yêu cầu tách phần, không nêu nhóm nào chốt | Có |
| 16 | Báo cáo chính thức vẫn theo từng nhóm, mỗi nhóm có V1, V2 riêng | Tái sử dụng cơ chế khóa hiện có; sửa một nhóm không buộc phát hành lại 6 nhóm còn lại | |
| 17 | Bản cho Kế toán chỉ có sheet tổng hợp và tham số, không có chi tiết việc | Quyền "chỉ tóm tắt" | |
| 18 | Trùng lịch xe, lái xe, ca trực chặn bằng ràng buộc loại trừ của PostgreSQL, cộng kiểm tra báo lỗi dễ hiểu ở ứng dụng | Đúng cả khi hai yêu cầu đến cùng lúc | |
| 19 | Xe thiếu hạn đăng kiểm hoặc bảo hiểm trong hồ sơ cũng bị coi là không đủ điều kiện. Không có nút bỏ qua | An toàn | |
| 20 | Khu vực "Chuyển tiếp" tính khi đọc, không có bảng riêng | Một việc một mã; không có nguy cơ nhân bản | |
| 21 | Tác vụ định kỳ chạy bằng tiến trình riêng (`npm run jobs`), khóa theo tên tác vụ | Chạy lại hoặc chạy song song không tạo trùng | |
| 22 | Giữ API `/api/v1` và thêm route mới cùng chỗ, không tạo `/api/v2` | Chỉ có giao diện này dùng API; tách phiên bản lúc này không có lợi | |
