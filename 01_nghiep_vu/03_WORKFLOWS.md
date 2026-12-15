# QUY TRÌNH, TRẠNG THÁI VÀ THẨM QUYỀN

## A. Đầu tuần: lập kế hoạch, giao việc

1. Phụ trách chọn bộ phận mình quản lý; chọn tuần ISO (Thứ 2 – Chủ nhật). Có thể lọc/duyệt mục tiêu T của từng nhân viên trong kỳ; nếu T chưa được duyệt, hiển thị cảnh báo, không tự gán T.
2. Chọn công việc **đang hiệu lực** từ catalog đúng bộ phận, theo vị trí nếu danh mục có giới hạn; chọn U, Q, mô tả đầu ra, checklist, phạm vi/ca/khu vực, hạn, người nhận. Giao việc chung phải chọn các cá nhân và tỷ phần đóng góp, tổng 100%; app tính điểm preview.
3. Chọn trạng thái `NHAP` (chưa công bố) hoặc `DA_GIAO`; khi công bố, giữ snapshot `catalog_version`, D, điểm chuẩn, unit, Q, số U, kỳ ghi điểm, assignment share. Hệ thống sinh thông báo.
4. Nhân viên truy cập phần “Công việc của tôi”, bấm nhận việc (đánh dấu đã đọc, KHÔNG bắt buộc đồng ý/không đồng ý để công việc có hiệu lực). Không nhận có thể tạo cảnh báo cho phụ trách.

## B. Trong tuần: tiến độ và kết quả

Trạng thái nghiệp vụ của **lượt việc** giữ đúng 7 trạng thái theo nguồn: `CHUA_THUC_HIEN`, `DANG_THUC_HIEN`, `CHO_XU_LY`, `TAM_DUNG`, `CHO_NGHIEM_THU`, `DA_NGHIEM_THU`, `DA_HUY`. `DRAFT` là trạng thái *kế hoạch/giao việc* riêng, không tính thành trạng thái thứ tám của công việc.

| Từ | Sang | Ai được thao tác | Điều kiện |
|---|---|---|---|
| Chưa thực hiện | Đang thực hiện | Nhân viên/Phụ trách | Có người và ngày giao hợp lệ |
| Chưa thực hiện/Đang thực hiện | Chờ xử lý | Nhân viên/Phụ trách | Phải có lý do và đầu mối xử lý |
| Đang thực hiện/Chờ xử lý | Tạm dừng | Phụ trách | Lý do, mốc rà soát hoặc quyết định ngoại lệ |
| Tạm dừng/Chờ xử lý | Đang thực hiện | Phụ trách/nhân viên nếu được mở | Nêu điều kiện tiếp tục |
| Đang thực hiện | Chờ nghiệm thu | Nhân viên | Nội dung hoàn thành, bằng chứng nếu bắt buộc theo mã |
| Chờ nghiệm thu | Đang thực hiện | Phụ trách | Không đạt/đề nghị bổ sung, lý do rõ |
| Chờ nghiệm thu | Đã nghiệm thu | Phụ trách | R∈{0,0.5,0.7,1}; nhận xét; thời điểm |
| Chưa thực hiện/Đang thực hiện/Chờ xử lý/Tạm dừng | Đã hủy | Phụ trách + quyền tùy nguyên nhân | Lý do, xét có lỗi nhân viên/ngoại lệ hay không |
| Đã nghiệm thu/Đã hủy | Đang thực hiện (ngoại lệ) | Lãnh đạo sau khi mở lại chính thức | Tạo quyết định và phiên bản, không xóa lịch sử cũ |

Một gói nhiều người có **trạng thái tổng** (phụ trách tổng hợp) và **trạng thái giao việc riêng** theo người; không được nghiệm thu tất cả tự động chỉ do 1 người nộp. Cùng gói, tổng phân bổ =100%.

## C. Cuối tháng: đánh giá, phê duyệt, khóa kỳ

1. Người quản lý chọn tháng; hệ thống tổng hợp điểm giao G và điểm nghiệm thu A cho mỗi nhân viên được phân công vào tháng. Việc chưa nghiệm thu được tách riêng, không coi là 0 điểm được duyệt một cách im lặng.
2. Trình bày T có hiệu lực, tỷ lệ A/T, điểm thưởng/phạt được duyệt, KPI, xếp loại ABC dự kiến; danh sách ngoại lệ, khiếu nại, các mục tiêu/kỳ chưa đủ điều kiện.
3. Manager bổ sung nhận xét và gửi bảng tổng hợp bộ phận ở trạng thái `SUBMITTED`. Lãnh đạo xem toàn công ty và mở phiếu/nguồn chứng cứ theo quyền.
4. Nếu thiếu điều kiện: Lãnh đạo `RETURNED` với lý do, quản lý xử lý và gửi lại. Nếu đầy đủ: Lãnh đạo `APPROVED`, hệ thống tạo snapshot các số và tham số, khóa kỳ `LOCKED`, sinh mã báo cáo.
5. Chỉ sau khóa kỳ mới hiện nút **“In PDF / Xuất XLSX / Xuất CSV cho Kế toán”** phiên bản chính thức. File có mã xác nhận, tên/kỳ/phòng, người lập, người duyệt, thời điểm, trạng thái, phiên bản công thức/quy chế.
6. Nếu phát hiện sai sau khóa: tạo yêu cầu điều chỉnh, Lãnh đạo xem xét, xuất phiên bản thay thế mới; bản cũ giữ nguyên và đánh dấu `SUPERSEDED`. Không UPDATE hoặc DELETE snapshot cũ.

**Trạng thái kỳ đánh giá:** `OPEN` → `DRAFT` → `SUBMITTED` → (`RETURNED` → `SUBMITTED`) → `APPROVED` → `LOCKED` → `SUPERSEDED` nếu thay thế bằng bản phát hành khác. `APPROVED` và `LOCKED` có thể thực hiện liền mạch trong một giao dịch để tránh xuất báo cáo nháp. Mỗi *bộ phận-tháng* có bảng đề xuất riêng; lãnh đạo phê duyệt ở phạm vi bộ phận hoặc tổng công ty theo chính sách phát hành.

## D. Khiếu nại

1. Nhân viên gửi khiếu nại có `task_review_id` hoặc `monthly_score_id`, nội dung, tệp (tùy chọn).
2. Hệ thống đặt `OPEN`, gửi thông báo phụ trách và hạn xử lý theo cấu hình (chưa được nguồn xác định). Phụ trách giải trình `RESPONDED`.
3. Nhân viên có thể chấp nhận `RESOLVED` hoặc đề nghị chuyển cấp `ESCALATED` (lãnh đạo). Nếu có ảnh hưởng KPI đã khóa, mở phiên bản điều chỉnh thay vì sửa thẳng.
4. Lãnh đạo `DECIDED`/`REJECTED` với quyết định, người duyệt, ngày và lý do. Khiếu nại đang `OPEN`/`ESCALATED` chặn khóa KPI của nhân viên liên quan.

## E. Mô hình nhóm/ca/tuần

- Một `work_package` đại diện một **đầu ra độc lập**. `assignment` gắn cá nhân, phạm vi và tỷ phần.
- Công việc theo ca/tuần có `service_date_from/to`, `shift_key`/`area_key` (khi có), kiểm soát trùng người/mã/ca/phạm vi. Thao tác “chăm sóc cây” là một phần TAP.04 tính theo tuần; không đánh dấu thêm 10 cây thành 10 đơn vị.
- Công việc tuần giao nhau qua tháng có trường `performance_month`. Nguyên tắc chọn tháng theo ngày kết thúc công việc là **đề xuất kỹ thuật chờ duyệt**, cần hiển thị trước giao.
- Trong tháng có 5 tuần lịch (hoặc tuần chồng), số lần được ghi theo **đầu ra tuần hợp lệ**, không nhân 4 cố định hoặc lấy số tuần bằng số dòng dữ liệu.

## F. Mermaid — quy trình chuẩn

```mermaid
flowchart LR
  M[Phụ trách: kế hoạch tuần] --> T[Chọn 1 trong 64 mã hiệu lực]
  T --> A[Giao việc, U, Q, S, thời hạn]
  A --> E[Nhân viên thực hiện]
  E --> S[Nộp kết quả và bằng chứng]
  S --> R{Phụ trách nghiệm thu}
  R -->|Bổ sung| E
  R -->|R=100/70/50/0| P[Điểm đạt từng người]
  P --> C[Tổng hợp tháng / kiểm tra ngoại lệ]
  C --> L{Lãnh đạo duyệt}
  L -->|Trả lại| M
  L -->|Phê duyệt và khóa| X[Phát hành báo cáo KPI cho kế toán]
```
