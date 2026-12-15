# QUY TẮC TÍNH KPI — NGUỒN NGHIỆP VỤ VÀ THIẾT KẾ

## 1. Định nghĩa và đơn vị tính

| Ký hiệu | Ý nghĩa | Điều kiện |
|---|---|---|
| D | Mức độ phức tạp công việc | Số nguyên 1..5, theo phiên bản danh mục được duyệt |
| B | Điểm chuẩn của một đơn vị | `B = D × 2` (nguồn KPI hiện tại) |
| U | Số đơn vị công việc hợp lệ | >0, tính theo **đơn vị gốc của mã** (tuần/ca/yêu cầu/sự kiện...) |
| Q | Hệ số quy mô | 1; 1,5; 2; quyết định trước khi thực hiện, ghi lý do nếu khác 1 |
| S_i | Tỷ phần được giao cho người i của gói | 0<S_i<=1; tổng tỷ phần của gói = 1; mặc định 1/N khi cùng chịu một đầu ra |
| R_i | Tỷ lệ nghiệm thu người i | 1; 0,7; 0,5; 0 (khi đã nghiệm thu) |
| G_i | Điểm giao của người i | `G_i = B × U × Q × S_i` |
| A_i | Điểm đạt của người i | `A_i = G_i × R_i` |
| T | Mục tiêu điểm tối thiểu/tháng đã duyệt của nhân viên | >0, snapshot theo người và tháng |
| Bonus | Điểm cộng kỳ | Tổng các khoản được duyệt; giới hạn 10 |
| Penalty | Điểm trừ kỳ | Tổng các khoản được duyệt; giới hạn 15 |

**KPI kỳ (0..∞):** `KPI = MAX(0, 100 × Σ A_i / T + MIN(10, Bonus) − MIN(15, Penalty))`.

**Chú ý:** Kỳ KPI là **tháng theo múi giờ Việt Nam**. Điểm hoàn thành/chưa hoàn thành không lấy từ trường trạng thái đơn thuần: chỉ nhiệm vụ được nghiệm thu đúng quy trình mới đóng góp A_i. Mỗi nhiệm vụ phải liên kết với `service_period_id` chỉ định chính thức để không ghi nhận hai tháng. Trong bản đầu, đề xuất xác định kỳ theo **ngày kết thúc đơn vị công việc**, tuần giao nhau qua tháng chỉ tính một lần vào tháng có ngày kết thúc; điều này **cần được Lãnh đạo duyệt** (DEC-06).

## 2. Điểm tối thiểu: mặc định, tùy chỉnh và phê duyệt

1. Quản trị/Lãnh đạo tạo mặc định tại 3 cấp: Bộ phận → Vị trí → Nhân viên/kỳ. Thứ tự ưu tiên: **override người-tháng > mặc định vị trí > mặc định bộ phận**. Không có nguồn thì trạng thái `CHƯA THIẾT LẬP`.
2. Một giá trị dù lấy từ mặc định vẫn phải được **chốt thành `employee_month_target_snapshot` và được duyệt cho kỳ** trước khi chấm chính thức. Chỉ ghi một T chính thức cho mỗi người-kỳ; thay thế T phải có lý do, quyền và phiên bản.
3. KPI thử 2 tháng: có thể để T do người quản lý quy ước; không lấy các ví dụ 80/100 làm T của người thật; không tự điều chỉnh KPI theo số việc thực tế nếu chưa có ngoại lệ được duyệt.
4. Công việc phát sinh hoặc thiếu việc khách quan: hệ thống **cảnh báo**, không ngầm tăng/giảm T. Điều chỉnh T là quyết định của Lãnh đạo ghi lịch sử, không tự động tính lại kỳ đã khóa.

## 3. Khung ABC tùy chỉnh, không chồng lấn

Nguồn hiện tại: `A: KPI >=95`, `B: 80 <= KPI <95`, `C: KPI <80`.

Yêu cầu mới: quản lý có thể đổi, ví dụ `A >=90`, `B: 80 <= KPI <90`, `C <80`.

**Đề xuất lưu dưới dạng biên dưới** `A_min`, `B_min` với điều kiện `A_min > B_min >=0` và khoảng liên tục: `A=[A_min, +∞)`, `B=[B_min, A_min)`, `C=[0, B_min)`. Khi admin muốn hiển thị “90–100”, UI giải thích: **>=90 kể cả >100**; tùy chọn cap 100 về sau cần quyết định riêng vì công thức nguồn KHÔNG có trần. Không cho lưu A=90, B=90 hoặc các khoảng hở.

Version `grading_policy` bắt đầu hiệu lực từ kỳ tháng (`YYYY-MM`); chỉ thay đổi ngưỡng cho kỳ chưa khóa; không tính lại snapshot đã phát hành. Ngưỡng không được cập nhật trực tiếp kiểu ghi đè bản cũ.

## 4. Nghiệm thu và trường hợp có nhiều người

- Cùng một đầu ra nhóm (ví dụ một sự kiện): lưu **một task_package**, nhiều `task_assignments`; điểm tổng của gói B×U×Q, phân bổ tỷ phần bằng 1. Cùng đầu ra: không ghi nhân đôi gói và không nhân đôi ca.
- Nếu mỗi người có sản phẩm **độc lập**, tạo hai gói khác nhau, có thể cùng mã công việc; không “chia đều” chỉ vì họ cùng bộ phận.
- Nếu toàn bộ gói đạt nhưng một người đóng góp chưa đạt, nghiệm thu R_i theo tiêu chí đã giao cho người đó; không dùng đánh giá cảm tính.
- `R=0` tương ứng đã nghiệm thu không đạt, không phải bỏ qua nhiệm vụ. `Đã hủy` do nguyên nhân khách quan chỉ không tính điểm khi có quyết định hủy hợp lệ, không xóa dấu vết. Hủy vì không hoàn thành không được ngụy trang thành “khách quan”.
- Đơn vị `tuần`: 1 gói/1 tuần/1 phạm vi đã giao; `ca`: 1 gói/ca hoặc đầu ra ca thực sự khác biệt; không phát sinh thêm U vì một ca có nhiều lượt khách, hoặc vì thêm các bước công việc đã bao hàm.

## 5. Ví dụ kiểm chứng (số giả định)

**VD-01 Hành chính SK.02:** D=4→B=8; U=1 kịch bản; Q=1,5; 1 người; R=70%; G=8×1×1,5=12; A=12×0,7=**8,4 điểm**.

**VD-02 Lễ tân LET.01:** D=3→B=6; 5 ca trực, Q=1, R=100%; G=A=**30 điểm**. Một ca có 10 khách vẫn là 1 ca đối với mã LET.01.

**VD-03 Tạp vụ TAP.01:** D=3→B=6; 4 ca/khu vực độc lập theo phân công; Q=1; R=70%; G=24; A=**16,8 điểm**. Không tách 4 hành động quét/lau/thu gom/thay túi thành 4 ca.

**VD-04 Bếp chính BEP.02:** D=4→B=8; U=5 ca; Q=1; R=100%; G=A=**40 điểm** (các suất ăn trong 1 ca không tự trở thành số U). Phụ bếp không mặc định có cùng điểm mã này.

**VD-05 Phụ bếp BEP.01:** D=3→B=6; U=5 ca; Q=1; R=70%; G=30, A=**21 điểm**. Điều kiện là nhân viên thực tế được phân công công đoạn này.

**VD-06 Bảo vệ BAV.03:** D=2→B=4; U=10 ca; Q=1; R=100%; G=A=**40 điểm**.

**VD-07 Chia gói:** SK.01 D=5→B=10; U=1; Q=2→gói 20; 2 người chia 50%/50%→G mỗi người=10. Nếu người A R=100% →A=10; người B R=70%→A=7; tổng điểm đạt 17; điểm giao của gói vẫn chỉ 20.

**VD-08 Tổng tháng:** Nhân viên có mục tiêu T=100 (ví dụ); điểm đạt tháng 91,4; thưởng +3, phạt −1; KPI = 91,4 +3−1 = **93,4**, xếp **B** theo 95/80, nhưng **A** theo ngưỡng minh họa 90/80 nếu quy tắc 90/80 đã được duyệt và có hiệu lực cùng kỳ.

**VD-09 Thiếu việc:** T=90, điểm được giao G=60 do không đủ khối lượng, hoàn thành A=60: tỷ lệ thô 66,67%; phải tạo ngoại lệ và chờ lãnh đạo xác minh/chốt. **KHÔNG tự loại C** trong trạng thái ngoại lệ còn mở. Nếu lãnh đạo quyết định giữ T thì kết quả có thể là C và phải có quyết định; nếu điều chỉnh T thì lưu cả T cũ/mới cùng lý do/phiên bản trước khi chốt.

**VD-10 Ranh giới ngưỡng:** chính sách A_min=90, B_min=80: 79,9999→C; 80→B; 89,9999→B; 90→A; 108→A. Tính toán bằng `Decimal`, **chỉ làm tròn khi hiển thị**, không làm tròn trước so sánh ngưỡng.

**VD-11 Đổi độ khó:** Mã MS03.01 D=5 trên gói đã giao → 10 điểm/đơn vị. Sau đó D đổi thành 4 cho kỳ tiếp theo. Nhiệm vụ trước vẫn snapshot B=10, không cập nhật thành 8.

**VD-12 Mục tiêu chưa duyệt:** A=80 điểm mà T trống/chưa duyệt → UI hiển thị tổng điểm 80 nhưng **KPI=Chưa đủ căn cứ**, không chia 0, không xuất báo cáo chính thức.

## 6. Điều kiện chặn phê duyệt cuối tháng

Trả `409 MONTH_NOT_READY` kèm mảng lý do nếu: mục tiêu người-tháng chưa được phê duyệt hoặc <=0; danh mục/đơn vị công việc áp dụng chưa hiệu lực; nhiệm vụ đến kỳ chưa nghiệm thu hoặc đang tranh luận; khiếu nại/ngoại lệ đang mở; tỷ phần điểm gói !=100%; bonus/penalty chưa có căn cứ/duyệt; có nhiệm vụ trùng ca/gói chưa xử lý; chưa có người có thẩm quyền ký duyệt. Không cho admin dùng thao tác sửa DB trực tiếp để “bỏ qua” điều kiện; nếu lãnh đạo thực hiện quyết định ngoại lệ, lưu quyết định riêng và làm hết điều kiện chặn có liên quan.

## 7. Phân biệt nghiệp vụ quản lý và trực tiếp

- Hành chính quản lý nhà bếp, lễ tân, tạp vụ, bảo vệ qua HC02.01–04; người trực tiếp được chấm theo BEP/LET/TAP/BAV. Không được cộng điểm trùng cùng đầu ra.
- LET.09: nhận yêu cầu và đặt xe; CT.02 Hành chính: điều phối lịch tổng thể/xung đột/thay thế. Hai nhiệm vụ chỉ đồng thời có điểm nếu thực sự có **hai kết quả** khác nhau.
- CSVC.02: HC phối hợp kiểm kê/đề xuất; Kế toán quản lý sổ/giá trị/hạch toán. HC03.04: HC tổng hợp dữ liệu công/nghỉ/làm thêm, không quyết định lương.
- Nhà bếp: BEP.09 áp cho bếp chính được giao trách nhiệm quản lý; phụ bếp thực hiện các mã thao tác trực tiếp.

## 8. Khoản thưởng/phạt KPI và tiền lương

Theo quy chế thử: cộng tối đa **10 điểm KPI**, trừ tối đa **15 điểm KPI** (không phải 10/15 điểm công việc). Mỗi khoản điều chỉnh phải có loại, mức, người duyệt, lý do và tham chiếu chứng cứ; không trừ trùng vì nhiệm vụ đã giảm R. Không tính lương hay số tiền từ KPI nếu không có quy định ngoài phạm vi bộ tài liệu này. File gửi Kế toán là **dữ liệu KPI đã phê duyệt** chứ không phải quyết định thu nhập.
