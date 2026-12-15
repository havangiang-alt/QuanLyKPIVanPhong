# Ưu tiên nguồn và xung đột chuyển đổi
| ID | Chủ đề | Legacy (tham khảo, KHÔNG tự áp dụng) | Quy tắc mới cho 7 nhóm | Hành động khi nâng cấp |
|---|---|---|---|---|
| MIG-01 | Phạm vi | 26 mã HC / 5 nhóm 64 mã | 7 nhóm, 88 dòng đang rà soát | Thêm NS/LX, không hủy catalog cũ; mapping version và nguồn |
| MIG-02 | Ngưỡng ABC | Có gói dùng A≥95, B≥80 | Pilot tham khảo A≥100/B≥80; chuẩn tùy chỉnh theo nhóm có duyệt | Version grading policy, không cập nhật tháng cũ |
| MIG-03 | Cơ cấu điểm | Gói 5 nhóm cũ có B×U×Q×share + bonus/penalty | D×2×Q×share×R; đơn vị phải là gói thực sự độc lập; bonus/penalty **không được coi là mặc định** | Kiểm tra U và chế độ legacy; không nhân mỗi chuyến/checklist; bổ sung thưởng/phạt chỉ khi được duyệt riêng |
| MIG-04 | Chuyến xe | Gói cũ có U số chuyến | Chuyến thường = 1 nhiệm vụ tổng hợp/tuần; chuyến đặc biệt độc lập | Chuyển trip journal thành chứng cứ; không tự mint KPI mỗi trip |
| MIG-05 | Ca trực | Cũ có thể điểm theo từng ca | Giao nhiệm vụ theo ca hợp lệ, theo catalog; không tính hành động checklist nhỏ | Model recurring tasks/shift occurrence rõ ràng |
| MIG-06 | Sổ báo cáo | Cũ có thể export đơn lẻ | Official report immutable V1/V2; accounting acknowledge và processing | Tạo report version + transmission + impact diff |
| MIG-07 | Trách nhiệm việc khẩn | Legacy không đủ thông tin | Điều phối tác động ghi old/new priority/deadline; không tự kết luận lỗi | Add task impact decisions + snapshots |
| MIG-08 | Nhân sự | Legacy không có hoặc không rõ | HR chỉ chuẩn bị BHXH, không kê khai; cung cấp dữ liệu công không tính lương | Scope catalog và RBAC chuẩn |
| MIG-09 | Xếp loại nghỉ hợp lệ | Legacy có thể xếp 0 | Cả tháng nghỉ hợp lệ = Không đánh giá, không 0 | Target calendar prorate + absence state |
| MIG-10 | Khóa kỳ | Legacy có reopen/sửa trực tiếp | Bản báo cáo đã phát hành immutable, mọi điều chỉnh tạo phiên bản | Migration flags + ledger + tests |

Các ví dụ và ngưỡng legacy chỉ dùng để kiểm tra dữ liệu cũ; tuyệt đối không tự áp lên kỳ pilot mới. Mọi mapping không xác minh được phải xuất báo cáo cần xem xét, KHÔNG sửa âm thầm.
