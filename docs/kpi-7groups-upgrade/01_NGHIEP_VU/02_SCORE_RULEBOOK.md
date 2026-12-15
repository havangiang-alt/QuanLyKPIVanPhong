# KPI RULEBOOK – NGHIỆP VỤ MỚI (AGREED trừ chỗ ghi PENDING)
## I. Định nghĩa
D ∈ {1,2,3,4,5} (độ khó catalog version); B=2×D; Q ∈ {1,1.5,2} là hệ số quy mô **được duyệt theo ngưỡng riêng từng mã**; Pool=B×Q cho 1 nhiệm vụ có đầu ra độc lập. S_i là tỷ phần được duyệt cho người i, Σ S_i=1 khi phân bổ hết quỹ; R_i ∈ {1,.7,.5,0} là tỷ lệ nghiệm thu. Điểm người i = Pool×S_i×R_i; khi 1 người S=1. Cộng các điểm task đã nghiệm thu vào tháng theo quyết định kỳ điểm của task. Không dùng float cho kết quả cuối.

**Chú ý tính chất lặp:** Mỗi đối tượng công việc độc lập được giao một task; KHÔNG nhân U tùy tiện. LX.01 = 1 nhiệm vụ tuần cho chuyến thông thường; số chuyến/quãng đường/chờ hợp lệ chỉ là căn cứ Q. Từng ca BV có thể là task occurrence theo lịch ca được duyệt, nhưng tick checklist không là task mới. Nhiệm vụ tuần/cặp ca chỉ tính một lần; cần unique dedupe scope.

## II. Ví dụ chuẩn xác
D4,Q1.5,R.7 → B8, Pool12, Earned8.4. D4,Q2,R.7→11.2. Hai người share .5/.5 trên Pool 10, R1/.7 → 5 và 3.5, tổng 8.5 (KHÔNG 10+7). Nghiệm thu lại 70%→100% sửa ledger từ 7→10 (delta+3), không tạo 7+10. Độ khó thay đổi D4→D5 sau giao task: task cũ snapshot Pool cũ.

## III. KPI tháng
Earned = Σ accepted points (không cap); Target = approved personal month target >0 (có prorate hợp lệ nếu nghỉ/đổi ca/chuyển nhóm, đã lãnh đạo duyệt); Achievement = Earned/Target×100% (có thể >100). Xếp hạng theo grade_policy_version có hiệu lực cho kỳ; pilot tham khảo A≥100,B≥80,C<80 (PENDING lãnh đạo duyệt chính thức). Nếu Target thiếu/0, có dispute/chặn close, thì grade `UNDETERMINED`. Nghỉ hợp lệ trọn tháng: `NOT_EVALUATED_VALID_ABSENCE`, không phải C/0. Báo cáo xem song song Earned/Target% và Earned/AssignedPool% với cảnh báo tải việc; Không tự dùng điểm KPI thay lương.

**Không mặc nhiên tiếp tục bonus/penalty legacy (+10/-15) hoặc cap 100.** Nếu app cũ có, phải migrate historical calculation mode và disable/flag policy mới cho tới khi có phê duyệt; không tự xóa lịch sử bonus/penalty tháng cũ.

## IV. Tiêu chí nghiệm thu
R=100%,70%,50%,0 theo tiêu chí/weights/critical requirement trong phiên bản mã; hệ thống gợi ý, Head phê duyệt. Có thể giảm R vì lỗi kết quả; chiết giảm chậm 10/20/30% theo mức tác động cụ thể được cấu hình và xác nhận chứng cứ; **không trừ cùng một khuyết điểm hai lần**. Đề xuất triển khai `raw_points` → `quality_points` → `late_adjustment` → `final_points` cùng reason; quy tắc thứ tự áp dụng late cần ghi ADR và được xác nhận trước khi enable production. Không tự áp mức phạt cho task bị head gia hạn hợp lệ.

Tự động nghiệm thu recurring 100% chỉ khi catalog cho phép, đã quá hạn báo ngoại lệ, không có biên bản lỗi, không có chặn an toàn, và job chạy idempotent; `acceptance_mode=AUTO_NO_EXCEPTION`, label công khai 'Tự động nghiệm thu – không ghi nhận ngoại lệ'. Không tạo phát biểu nhân viên đã được kiểm tra thực địa. Có phản hồi lỗi được xác minh thì head chỉnh theo quy tắc, có history. Cơ chế cấp điểm không phải cơ chế kiểm tra vệ sinh/safety tuyệt đối.

## V. Ngoại lệ và phân công
- Không đủ việc khách quan: head đề xuất target change, leadership xác nhận; không tự tăng điểm hoặc giảm target.
- Phân vai chéo nhóm: lead/contributor, task package một quỹ; người thực hiện thực tế mới có điểm, quyền head approve.
- Reaccept chỉ trong deadline task/code; head gia hạn trước khóa; sau khóa lãnh đạo mới phê duyệt và sinh bản báo cáo mới.
- Hủy: chỉ có điểm cho sản phẩm độc lập đã xác minh, approved; không tự hủy để né C.
- Điều phối khẩn cấp: head duyệt task impacts, lưu deadline/priority trước và sau; không tự trừ điểm vì delay được gia hạn.
- Precision: tính đủ độ chính xác bằng decimal, hiển thị 2 số thập phân; không round trước classification.

## VI. Guard rails chốt kỳ
Không thể xuất official khi target chưa duyệt; valid catalog/policy thiếu; task cần nghiệm thu chưa xử lý; dispute chưa xong; shared shares không hợp lệ; adjustment chưa được phê duyệt; duplicate allocation; hoặc sai thẩm quyền. Chặn phải trả reason_codes; lãnh đạo giải quyết blockers bằng quyết định nghiệp vụ hợp lệ (không dùng API bypass).
