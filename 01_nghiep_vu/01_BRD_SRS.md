# BRD / SRS — WEB APP QUẢN LÝ KPI KHỐI VĂN PHÒNG

**Phiên bản đặc tả:** 3.0; **đối tượng:** 5 bộ phận/21 nhân sự tham chiếu; **nguồn chuẩn:** tài liệu trong `reference_private/`. Mọi phần đánh dấu **ĐỀ XUẤT THIẾT KẾ** không phải quyết định đã phê duyệt.

## A. Nhu cầu, mục tiêu, phạm vi

**Bài toán:** Thay thế quy trình tổng hợp thủ công bằng Excel; cho phép Phụ trách bộ phận giao việc hằng tuần, nhân viên cập nhật và gửi nghiệm thu, Phụ trách đánh giá theo danh mục chuẩn, Lãnh đạo phê duyệt KPI cuối tháng; có báo cáo chính thức cho bộ phận Kế toán. Mỗi nhân viên có chỉ tiêu điểm tối thiểu tự khai báo/duyệt riêng; không ép cùng chuẩn đầu điểm giữa các vị trí có bản chất khác nhau.

**Đầu ra bắt buộc:** ứng dụng có xác thực; 5 bộ phận; 64 mã công việc theo phiên bản; 21 hồ sơ tham chiếu; 4 vai trò; giao việc/tiến độ/bằng chứng/nghiệm thu/khiếu nại; cấu hình ABC; tổng hợp/duyệt/khóa KPI; dashboard; PDF/Excel/CSV; nhật ký bất biến; chạy thử 2 tháng; triển khai có thể sao lưu.

**Ngoài phạm vi MVP:** tính tiền lương, thưởng tiền mặt, công thức lương/BHXH/thuế, máy chấm công, hệ thống lịch lái xe, quản lý mua sắm chi tiết, công cụ gọi điện, OCR giấy tờ, nhận diện khuôn mặt, chấm điểm bằng AI; các nhu cầu này có thể tích hợp riêng sau. **Báo cáo KPI gửi kế toán** không phải chỉ thị tự động trừ lương.

## B. Vai trò và đối tượng (Actor)

| Vai trò | Phạm vi | Chức năng then chốt |
|---|---|---|
| `SYSTEM_ADMIN` (Quản trị) | Toàn hệ thống, có log | Người dùng, vai trò, cấu hình, danh mục, vận hành, khôi phục, tra cứu tất cả |
| `COMPANY_LEADER` (Lãnh đạo) | Tất cả 5 bộ phận | Dashboard; mục tiêu; phê duyệt danh mục/quy chế; ngoại lệ; phê duyệt cuối và khóa kỳ; ký phát hành báo cáo |
| `DEPARTMENT_MANAGER` (Phụ trách bộ phận) | Các bộ phận có phân quyền `department_membership` | Xem toàn bộ danh mục chỉ-đọc; xem nhân viên thuộc bộ phận; kế hoạch/giao việc; duyệt nhiệm vụ; lập đề nghị tổng hợp tháng; báo cáo bộ phận |
| `EMPLOYEE` (Nhân viên) | Chỉ dữ liệu cá nhân | Xem việc của mình; cập nhật; tải tệp minh chứng; đề nghị hoàn thành; xem đánh giá; gửi/tra cứu khiếu nại |

Một người có thể có nhiều vai trò và phụ trách >1 bộ phận nếu được Admin phân quyền. Tài khoản kế toán **không là vai trò thứ 5** ở MVP; nhận file có mã phát hành từ lãnh đạo, hoặc bổ sung quyền đọc báo cáo riêng bằng yêu cầu sau. Không tự đặt vai trò lãnh đạo cho nhân sự trong tệp nguồn.

## C. Yêu cầu chức năng (mức ưu tiên: P0=phải có trước pilot; P1=bổ sung vận hành; P2=sau pilot)

### C1. Tài khoản, bảo mật và nhân sự
| ID | Ưu tiên | Yêu cầu | Điều kiện nghiệm thu |
|---|---|---|---|
| FR-001 | P0 | Đăng nhập/đăng xuất và phiên làm việc | Session bảo mật; người chưa xác thực không gọi được API riêng tư |
| FR-002 | P0 | Admin thêm, sửa, khóa/mở user, kích hoạt và đặt lại mật khẩu | Không mất lịch sử điểm khi vô hiệu user; email trùng bị chặn |
| FR-003 | P0 | Người dùng tự đổi mật khẩu | Yêu cầu mật khẩu hiện tại; vô hiệu session khác sau đổi |
| FR-004 | P0 | Admin quản lý nhân sự: mã, họ tên, ngày sinh, điện thoại, email, chức danh, bộ phận, tình trạng | DOB/Email được để trống nếu nguồn thiếu; có validation |
| FR-005 | P0 | Quản lý 5 bộ phận, vị trí (Bếp chính/Phụ bếp) | Seed 5 bộ phận; phân biệt vị trí nhà bếp |
| FR-006 | P0 | Gắn vai trò và phân quyền theo nhiều bộ phận | Manager LT không truy cập danh sách việc/nhân viên BV |
| FR-007 | P0 | Mọi API kiểm tra quyền ở server | Nhân viên không đọc được KPI/file của người khác bằng ID tự sửa |
| FR-008 | P1 | Tìm kiếm, lọc, nhập/xuất hồ sơ nhân sự | Import có preview và kiểm tra trùng mã/định dạng |
| FR-009 | P1 | Nhật ký thao tác tài khoản/cấp quyền | Ghi ai, lúc nào, thay đổi gì, IP/user-agent khi cần |

### C2. Danh mục và chính sách KPI
| ID | Ưu tiên | Yêu cầu | Điều kiện nghiệm thu |
|---|---|---|---|
| FR-010 | P0 | Quản lý danh mục 64 mã theo 5 nhóm/12 nhóm con nếu có | Import đủ và giữ nguyên các cột Excel nguồn |
| FR-011 | P0 | Thêm, sửa, ngừng sử dụng công việc; không xóa cứng mã đã dùng | Có bản mới khi thay đổi tên/độ khó/đơn vị/tiêu chí |
| FR-012 | P0 | Chỉnh độ phức tạp 1–5, điểm quy đổi, hệ số quy mô | Điểm chuẩn = D×2 mặc định; gắn phiên bản |
| FR-013 | P0 | Phê duyệt phiên bản danh mục trước khi dùng chấm chính thức | 38 mã trạng thái DRAFT; chỉ duyệt mới enable, có log |
| FR-014 | P0 | Định nghĩa mức KPI tối thiểu mặc định theo bộ phận/vị trí (có thể trống) | Cho phép cài mặc định, nhưng KHÔNG giả định số nếu chưa nhập |
| FR-015 | P0 | Ghi đè mục tiêu theo từng nhân viên/kỳ tháng và phê duyệt | Giá trị ưu tiên: override người-tháng > mặc định vị trí > bộ phận; phê duyệt snapshot |
| FR-016 | P0 | Chỉnh ngưỡng ABC theo phiên bản có ngày hiệu lực | Cho phép A>=90, B>=80 như ví dụ; mặc định quy chế nguồn A>=95 |
| FR-017 | P0 | Kiểm tra tính liên tục/không chồng lấn khoảng điểm | Tại ranh giới 90 phải thuộc đúng 1 loại; >100 thuộc A nếu mở trên |
| FR-018 | P0 | Cấu hình nghiệm thu 0/50/70/100 và hệ số quy mô 1/1,5/2 | Khóa theo chính sách đang hiệu lực; thay đổi cần phiên bản duyệt |
| FR-019 | P1 | Xem lịch sử các phiên bản, so sánh cấu hình | Nhiệm vụ đã tạo không thay điểm ngược thời gian |
| FR-020 | P1 | Import bổ sung từ Excel chuẩn hóa, mapping cột và báo lỗi | Không nhân đôi các mã; idempotent |

### C3. Kế hoạch và giao việc theo tuần
| ID | Ưu tiên | Yêu cầu | Điều kiện nghiệm thu |
|---|---|---|---|
| FR-021 | P0 | Phụ trách bộ phận tạo kế hoạch tuần ISO (thứ Hai–Chủ nhật) | Bộ phận, tuần, phân công theo nhân viên; lọc tháng |
| FR-022 | P0 | Chọn việc từ danh mục đúng bộ phận và có hiệu lực | Không giao mã draft vào kế hoạch KPI chính thức |
| FR-023 | P0 | Nhập mô tả, kết quả, tiêu chí, kỳ ghi nhận, ngày đến hạn, số đơn vị và quy mô | Tính preview điểm giao ngay; yêu cầu không hợp lệ bị chặn |
| FR-024 | P0 | Phân công 1 hoặc nhiều nhân viên, điểm chia công bằng | Điểm gói chung phân bổ không vượt 100%; mặc định chia đều |
| FR-025 | P0 | Tạo việc định kỳ từ mẫu tuần/ca, kiểm soát trùng | Không sinh trùng cùng người/mã/ca/khu vực/tuần |
| FR-026 | P0 | Nhân viên xem danh sách việc cá nhân theo tuần/tháng | Chỉ hiện việc mình, có lọc trạng thái/hạn |
| FR-027 | P0 | Cập nhật tiến độ và trạng thái có quy tắc | Không cho chuyển vô điều kiện từ hủy sang đã nghiệm thu |
| FR-028 | P0 | Theo dõi việc quá hạn, chờ xử lý, tạm dừng | Có người chịu trách nhiệm; lịch sử đổi hạn |
| FR-029 | P1 | Sao chép kế hoạch từ tuần trước, chỉnh trước khi giao | Không chép cả kết quả nghiệm thu hoặc chứng cứ cũ |
| FR-030 | P1 | Giao việc đột xuất ngoài kế hoạch với lý do | Phụ trách duyệt; phân biệt phát sinh và thường xuyên |

### C4. Bằng chứng, nghiệm thu và khiếu nại
| ID | Ưu tiên | Yêu cầu | Điều kiện nghiệm thu |
|---|---|---|---|
| FR-031 | P0 | Upload minh chứng (tùy việc), ghi nhận nộp kết quả | Tệp kiểm tra loại/dung lượng/quyền, không public URL |
| FR-032 | P0 | Nhân viên đề nghị hoàn thành từng nhiệm vụ | Khóa phiên bản kết quả nộp, chuyển chờ nghiệm thu |
| FR-033 | P0 | Phụ trách nghiệm thu 0/50/70/100 + nhận xét | Chỉ khi phê duyệt mới cộng điểm đạt; người duyệt và timestamp |
| FR-034 | P0 | Từ chối/yêu cầu bổ sung với lý do | Trả lại đang thực hiện hoặc trạng thái chờ xử lý theo luồng |
| FR-035 | P0 | Nhân viên khiếu nại điểm nhiệm vụ hoặc điểm KPI tháng | Có hạn tiếp nhận cấu hình; tạo mã khiếu nại và dấu vết |
| FR-036 | P0 | Phụ trách phản hồi/giải trình; lãnh đạo quyết định trường hợp tranh chấp | Chỉ sửa điểm bằng quyết định có lý do, log và quyền |
| FR-037 | P0 | Ngoại lệ: thiếu việc khách quan, nghỉ hợp lệ, lỗi hệ thống, đổi lịch, v.v. | Không tự loại C khi có ngoại lệ mở; lãnh đạo duyệt cách xử lý |
| FR-038 | P1 | Nhận xét, checklist, nhật ký tiến độ và lịch sử bằng chứng | Hiển thị timeline theo thời gian, phân quyền |

### C5. Tính KPI, tháng, báo cáo và vận hành
| ID | Ưu tiên | Yêu cầu | Điều kiện nghiệm thu |
|---|---|---|---|
| FR-039 | P0 | Tính điểm từng lượt theo D×2×U×Q×share×R | Tính Decimal, đối chiếu kết quả reference calculator |
| FR-040 | P0 | Cộng điểm theo người và kỳ tháng được chốt | Một gói có hai người không nhân đôi điểm toàn gói |
| FR-041 | P0 | Tính KPI tháng theo mục tiêu T được duyệt + điều chỉnh | Không chia T=0; giới hạn bonus +10/penalty −15 |
| FR-042 | P0 | Tính loại ABC theo phiên bản ngưỡng có hiệu lực trong kỳ | Đổi ngưỡng kỳ mới không đổi kết quả kỳ khóa |
| FR-043 | P0 | Phụ trách bộ phận lập và gửi bảng tổng hợp KPI tháng | Danh sách nhân viên, điểm giao, đạt, T, KPI, loại, ngoại lệ |
| FR-044 | P0 | Lãnh đạo duyệt, yêu cầu sửa, khóa kết quả tháng | Kỳ khóa không bị sửa thông thường; có mã phiên bản báo cáo |
| FR-045 | P0 | Xuất PDF in, Excel và CSV gửi Kế toán chỉ sau phê duyệt | Báo cáo có kỳ, mã phát hành, người duyệt, ngày duyệt |
| FR-046 | P0 | Dashboard cá nhân, phòng ban, toàn công ty tùy quyền | Thống kê tiến độ, chờ nghiệm thu, quá hạn, KPI sơ bộ/chính thức |
| FR-047 | P0 | Lưu lịch sử công việc/điểm, lọc tuần/tháng/năm | Đối chiếu được dữ liệu với snapshot kỳ |
| FR-048 | P0 | Cấm phát hành khi thiếu mục tiêu/ngoại lệ/khiếu nại hoặc chưa nghiệm thu theo kỳ | Hiển thị checklist blocking reasons |
| FR-049 | P1 | Thông báo nhận việc, gần hạn, cần duyệt, kết quả, khiếu nại | Có thông báo trong ứng dụng, tránh lộ thông tin người khác |
| FR-050 | P1 | Export báo cáo theo phòng, so sánh nhóm vị trí, lịch sử KPI | Không so sánh điểm thô giữa vị trí khác nhau như kết luận chất lượng |
| FR-051 | P1 | Nhật ký thay đổi có bản trước/bản sau | Kiểm tra ai sửa điểm, ngưỡng, mục tiêu, deadline |
| FR-052 | P1 | Sao lưu/khôi phục và kiểm tra trạng thái hệ thống | Có hướng dẫn và kiểm thử phục hồi |
| FR-053 | P1 | Hủy/kết thúc nhiệm vụ hoặc khóa tài khoản không xóa lịch sử | Lưu lý do và người có quyền thao tác |
| FR-054 | P1 | Tính KPI tháng thử riêng với bản chính thức | Bản nháp có nhãn; báo cáo payroll chỉ cho kỳ khóa |
| FR-055 | P2 | Nâng cấp tích hợp email/SSO hoặc hệ thống kế toán | Chỉ thêm khi có API/phê duyệt riêng |

## D. Use Case đầu cuối

- **UC01** Admin tạo bộ phận → import hồ sơ nhân sự → phân quyền quản lý → mở tài khoản an toàn.
- **UC02** Lãnh đạo duyệt danh mục, quy tắc, ngưỡng ABC, điểm KPI tối thiểu theo kỳ.
- **UC03** Phụ trách lập tuần, chọn mã công việc chuẩn, người thực hiện và thời hạn, công bố kế hoạch.
- **UC04** Nhân viên nhận việc, cập nhật tiến độ, đính kèm kết quả (nếu có) và đề nghị hoàn thành.
- **UC05** Phụ trách kiểm tra, nghiệm thu và trả phản hồi hoặc điểm.
- **UC06** Nhân viên khiếu nại → phản hồi → lãnh đạo quyết định nếu ảnh hưởng xếp loại.
- **UC07** Phụ trách tổng hợp tháng → lãnh đạo phê duyệt/khóa → báo cáo ký phát hành cho kế toán.
- **UC08** Admin hoặc lãnh đạo chỉnh chính sách ở kỳ tương lai, giữ snapshot lịch sử.

## E. Quy tắc xác nhận đầu vào và phi chức năng

- Tên nhân viên từ tệp nguồn; mã nhân sự duy nhất; số điện thoại là chuỗi, không ép kiểu số; ngày sinh được để NULL khi chưa có; email rỗng vẫn có thể có nhân sự nhưng không mở tài khoản bằng email rỗng.
- D và U phải dương, D ∈ {1,2,3,4,5}; Q theo chính sách áp dụng; tỷ lệ nghiệm thu đúng tập giá trị; `target>0` để xếp loại. Số điểm Decimal (không dùng JS float cho tính toán trọng yếu).
- Mỗi thay đổi trạng thái, điểm, phạm vi, mục tiêu, chính sách hoặc xuất báo cáo phải ghi nhật ký. Không tiết lộ dữ liệu KPI qua URL attachment công khai.
- **NFR:** giao diện tiếng Việt/điện thoại và máy bàn; chuẩn hóa timezone `Asia/Ho_Chi_Minh`; lưu timestamp UTC; pagination/filter cho danh mục/lịch sử; transaction cho phê duyệt tháng; idempotency khi tạo công việc/nhập lại seed; sao lưu mã hóa; test smoke sau deploy; mật khẩu băm Argon2id; DB private network; TLS; bảo vệ brute-force/CSRF/IDOR.
- KPI dùng hỗ trợ đánh giá nội bộ; trước khi tích hợp tính lương cần quy định tiền lương/thưởng hợp lệ được phê duyệt riêng. Không tự suy diễn việc điểm dưới 80 tương đương trừ tiền.
