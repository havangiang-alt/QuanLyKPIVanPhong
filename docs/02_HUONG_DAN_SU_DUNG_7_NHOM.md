# Hướng dẫn phần mới: KPI 7 nhóm

Bổ sung cho [hướng dẫn sử dụng](02_HUONG_DAN_SU_DUNG.md). Khi hai tài liệu khác nhau, làm theo tài liệu này.

Bản Word để in, ký ban hành (v2.0, 16/12/2026): [Quy chế giao việc, nghiệm thu và tính điểm KPI 7 nhóm](tai-lieu-ban-hanh/Quy_che_giao_viec_va_tinh_diem_KPI_Van_phong_7_nhom_v2.docx) và [Hướng dẫn sử dụng theo từng vai trò, có ảnh màn hình](tai-lieu-ban-hanh/Huong_dan_su_dung_KPI_Van_phong_theo_vai_tro_v2.docx). Ảnh chụp lại bằng `npx playwright test -c tools/doc-shots` (dữ liệu demo, CSDL kiểm thử).

Tài khoản demo mới: `truongphong.hc` (Trưởng phòng Hành chính), `ketoan.demo` (Kế toán), `nhanvien.ns1`–`ns2`, `nhanvien.lx1`–`lx2`.

## Chuẩn bị (làm một lần)

1. **Quản trị** tạo tài khoản lãnh đạo, Trưởng phòng Hành chính, Kế toán và nhân viên; khai báo chức danh của nhóm Nhân sự, Lái xe tại **Nhóm công việc**.
2. **Trưởng phòng** mở **Danh mục công việc**, rà từng mã: bổ sung tiêu chí chấm (dấu `*` là trọng yếu), ngưỡng hệ số 1,5 và 2. **Lãnh đạo** duyệt. Mã chưa duyệt không giao được.
3. **Lãnh đạo** duyệt "Quy tắc KPI 7 nhóm" tại **Cấu hình KPI** và chọn tháng bắt đầu. Trước tháng đó mọi thứ vẫn theo quy chế cũ.
4. Trưởng phòng nhập, lãnh đạo duyệt **Điểm KPI tối thiểu** từng người.
5. Lãnh đạo quyết định các mục tại **Điều kiện vận hành**.

## Trưởng phòng Hành chính

| Việc | Màn hình |
|---|---|
| Cấu hình việc lặp lại của từng người; tạo nháp và giao việc cả tuần | Lịch việc lặp lại |
| Duyệt việc nhân viên tự đề xuất (cả 7 nhóm) | Đề xuất của nhân viên |
| Thêm việc phát sinh hoặc bỏ việc nháp của một nhóm trước khi giao | Kế hoạch tuần |
| Xem việc chuyển tiếp, theo kế hoạch, phát sinh | Công việc tuần |
| Xử lý quá tải, giãn hạn, chuyển người | Điều phối tải việc; hoặc mở từng việc |
| Nghiệm thu: đánh dấu tiêu chí đạt rồi chọn mức | Chờ nghiệm thu |
| Xếp ca, xử lý bàn giao có ngoại lệ, đóng sự cố | Lịch ca, bàn giao |
| Duyệt xe, gom chuyến thường cuối tuần thành một việc LX.01 | Lịch xe |
| Giao kiểm tra, xác nhận khắc phục | Kiểm tra chất lượng |
| Trình KPI tháng | Bảng KPI nhóm |

### Giao việc tự động hằng tuần

1. **Cấu hình một lần.** Mở **Lịch việc lặp lại**. Mỗi người là một khung, bấm **Thêm việc**: chọn mã đã duyệt, ngày bắt đầu/đến hạn trong tuần, hệ số Q và chu kỳ:
   - *Hằng tuần*;
   - *2 tuần/lần*: chọn tuần bắt đầu chu kỳ;
   - *Hằng tháng*: tạo ở tuần có thứ Hai đầu tiên của tháng.
   Chọn nhiều người là **một việc chung**: điểm của việc được chia đều, hoặc nhập tỷ lệ (ví dụ 60, 40; tổng 100). Khung của mỗi người hiện điểm dự kiến mỗi tuần, cả tháng và so với điểm tối thiểu. Nút **Sao chép lịch** chép các việc riêng sang người khác cùng nhóm.
2. **Sáng thứ Bảy** hệ thống tự tạo việc nháp tuần sau cho cả 7 nhóm và báo cho Trưởng phòng (cần lãnh đạo bật "Tự tạo việc nháp tuần sau" tại **Điều kiện vận hành**). Có thể bấm **Tạo việc nháp** để tạo ngay. Người đang nghỉ, mã chưa duyệt bị bỏ qua, có ghi lý do. Chạy lại không tạo trùng.
3. **Xem lại.** Bảng "Giao việc tuần" liệt kê từng nhóm; bấm tên nhóm để thêm việc phát sinh, bỏ việc nháp hoặc đổi người. Nhân viên chưa thấy việc nháp, việc nháp chưa có điểm.
4. **Bấm "Giao việc tuần"** một lần: việc nháp của mọi nhóm được giao, nhân viên nhận thông báo.

Sửa hoặc ngừng một việc lặp lại chỉ áp dụng từ lần tạo sau; việc đã tạo giữ nguyên.

### Nhập ngày giờ và ghi nhận việc đã làm

- Ô ngày gõ theo **dd/mm/yyyy** (ví dụ 05/03/2027, cũng nhận 5/3/27) hoặc bấm biểu tượng lịch để chọn. Ô giờ nhận 9, 9h, 9:30, 9h30.
- Giờ mặc định của mọi việc là **08:00 bắt đầu, 17:30 đến hạn**; sửa theo thực tế.
- Một người được làm nhiều việc trong ngày, kể cả trùng giờ. Hệ thống chỉ chặn khi trùng hẳn: cùng mã, cùng tên việc, cùng ca/khu vực và cùng giờ bắt đầu.
- **Việc đã làm nhưng chưa kịp tạo:** tạo việc với ngày đã làm (lùi tối đa 30 ngày, tháng đó chưa khóa). Khi hạn đã qua, phải ghi **Lý do ghi nhận bổ sung**; việc được giao ngay, gắn nhãn "Ghi nhận bổ sung", không tính quá hạn hay nộp sau hạn. Nhân viên cũng đề xuất được việc đã làm theo cách này, Trưởng phòng duyệt.

Nhân viên nghỉ trọn tháng: lập ngoại lệ "Nghỉ hợp lệ", lãnh đạo chọn "Nghỉ trọn tháng: không đánh giá".

## Nhân viên

- **Công việc tuần** là màn hình chính. Đầu tuần Trưởng phòng giao việc có thời hạn rõ ràng. Trong tuần, có việc phát sinh thì nhân viên (cả 7 nhóm) bấm **Đề xuất công việc** để ghi lại như nhật ký công việc: mặc định hôm nay, 08:00–17:30, sửa giờ bắt đầu/kết thúc theo thực tế. Trưởng phòng duyệt thì việc mới được tính điểm.
- Ví dụ Hành chính: trực thay lễ tân thì đề xuất mã **HC03.05 – Trực thay lễ tân** (độ phức tạp 1), ghi đúng giờ trực; mỗi lượt trực là một việc, trong lúc trực vẫn đề xuất được việc khác.
- **Bảo vệ:** mở ca của mình để ghi nhật ký, bàn giao. Người ca sau phải tự đăng nhập và xác nhận nhận ca.
- **Lái xe:** mở **Lịch xe**, bấm **Kiểm tra và xuất xe** trước khi đi, **Kết thúc chuyến** khi đã dừng xe.
- Thông báo có nút **Xác nhận đã nắm** (việc khẩn, đổi ca, an toàn) cần bấm xác nhận.

## Kế toán

Mở **Báo cáo chính thức**, tải PDF/Excel/CSV, bấm **Xác nhận tiếp nhận** cho từng phiên bản và cập nhật tình trạng xử lý. Khi có bản thay thế, màn hình chỉ ra đúng người thay đổi và nhắc đối chiếu nếu bản trước đã dùng.

## Cách tính

Điểm giao = độ khó × 2 × hệ số quy mô × tỷ phần. Điểm đạt = điểm giao × mức nghiệm thu (100, 70, 50 hoặc 0%). KPI tháng = tổng điểm đạt ÷ điểm tối thiểu × 100, không giới hạn ở 100.

Ví dụ: độ khó 4, hệ số 1,5, nghiệm thu 70% → 4 × 2 × 1,5 × 0,7 = 8,4 điểm.
