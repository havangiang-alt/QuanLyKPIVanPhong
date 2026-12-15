from docx import Document
from docx.shared import Inches,Pt,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_BREAK
from pathlib import Path
B=Path(__file__).resolve().parents[1]
out=B/'docx/Bo_Phan_Tich_Thiet_Ke_Tong_Quan_KPI_5_Bo_Phan.docx'
d=Document();sec=d.sections[0];sec.page_height=Inches(11);sec.page_width=Inches(8.5);sec.top_margin=Inches(.76);sec.bottom_margin=Inches(.72);sec.left_margin=Inches(.78);sec.right_margin=Inches(.78)
styles=d.styles;normal=styles['Normal'];normal.font.name='Arial';normal.font.size=Pt(10.2);normal.font.color.rgb=RGBColor(36,47,59);normal.paragraph_format.space_after=Pt(5);normal.paragraph_format.line_spacing=1.13
for nm,size,color,space in [('Title',23,(15,46,75),15),('Subtitle',11,(93,113,126),8),('Heading 1',15,(14,72,105),10),('Heading 2',11.8,(10,91,112),7)]:
 s=styles[nm];s.font.name='Arial';s.font.size=Pt(size);s.font.bold=(nm not in ['Subtitle']);s.font.color.rgb=RGBColor(*color);s.paragraph_format.space_before=Pt(space);s.paragraph_format.space_after=Pt(6)

def p(t='',style=None):
 return d.add_paragraph(t, style=style)
def h(t,l=1):d.add_heading(t,level=l)
def ul(t):return d.add_paragraph(t,style='List Bullet')
def table(headers, rows, widths=None,fs=9):
 t=d.add_table(rows=1,cols=len(headers));t.alignment=WD_TABLE_ALIGNMENT.CENTER;t.autofit=False
 if widths:
  for ix,w in enumerate(widths):t.columns[ix].width=Inches(w)
 for j,x in enumerate(headers):
  c=t.rows[0].cells[j];c.text=x;c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER;set_shading(c,'183B55')
  for par in c.paragraphs:
   for r in par.runs:r.font.bold=True;r.font.color.rgb=RGBColor(255,255,255);r.font.size=Pt(fs)
 for row in rows:
  cells=t.add_row().cells
  for j,x in enumerate(row):
   cells[j].text=str(x);cells[j].vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
   for par in cells[j].paragraphs:
    for r in par.runs:r.font.size=Pt(fs)
  for c in cells:set_margin(c,110)
 for c in t.rows[0].cells:set_margin(c,110)
 header=OxmlElement("w:tblHeader");header.set(qn("w:val"),"true");t.rows[0]._tr.get_or_add_trPr().append(header)
 if widths:
  for row in t.rows:
   for j,w in enumerate(widths):row.cells[j].width=Inches(w)
 for row in t.rows:
  row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
 d.add_paragraph('')
 return t

def set_shading(cell,fill):
 tcPr=cell._tc.get_or_add_tcPr();sh=OxmlElement('w:shd');sh.set(qn('w:fill'),fill);tcPr.append(sh)
def set_margin(cell,v):
 tc=cell._tc;tcPr=tc.get_or_add_tcPr();mar=tcPr.first_child_found_in('w:tcMar')
 if mar is None:mar=OxmlElement('w:tcMar');tcPr.append(mar)
 for m in ['top','start','bottom','end']:
  el=OxmlElement('w:'+m);el.set(qn('w:w'),str(v));el.set(qn('w:type'),'dxa');mar.append(el)

# COVER
x=p('BỘ PHÂN TÍCH VÀ THIẾT KẾ');x.style='Title'
y=p('WEB APP QUẢN LÝ KPI KHỐI VĂN PHÒNG');y.style='Title'
z=p('05 bộ phận  •  04 vai trò  •  64 công việc  •  21 nhân sự tham chiếu');z.style='Subtitle'
p('Tài liệu tóm lược dành cho quản lý và bàn giao phát triển với Claude Code. Chi tiết triển khai, quyền, API, cơ sở dữ liệu, công thức và kiểm thử nằm trong thư mục đi kèm.')
table(['Thông tin','Giá trị'],[
 ('Phạm vi bộ phận','Hành chính; Lễ tân; Tạp vụ; Nhà bếp; Bảo vệ'),
 ('Vai trò','Quản trị hệ thống; Lãnh đạo công ty; Phụ trách bộ phận; Nhân viên'),
 ('Danh mục','64 mã lấy trực tiếp từ bảng chuẩn hóa mới nhất (30/9/6/9/10)'),
 ('Nhân sự tham chiếu','21 người: 3 HC, 2 LT, 4 TV, 7 Bếp (2 bếp chính + 5 phụ), 5 BV'),
 ('Trạng thái','BẢN THIẾT KẾ / CHƯA PHẢI PHẦN MỀM ĐÃ PHÁT TRIỂN'),
 ('Nguồn dữ liệu','Excel danh mục 64 mã; Excel nhân sự; Excel công việc thực tế; Word hướng dẫn và quy chế dự thảo')
],[1.45,5.25],9.2)
h('1. Mục tiêu và nguyên tắc',1)
p('Hệ thống tổ chức toàn bộ chu trình công việc: Đầu tuần phụ trách giao việc theo danh mục; nhân viên thực hiện, cập nhật và nộp bằng chứng; phụ trách nghiệm thu; cuối tháng tổng hợp; lãnh đạo phê duyệt và khóa; phát hành báo cáo KPI cho Kế toán. Nhân viên chỉ xem dữ liệu của mình; người phụ trách xem toàn bộ nhân viên thuộc bộ phận được phân công; lãnh đạo theo dõi toàn công ty; quản trị toàn quyền có lưu nhật ký.')
p('Ứng dụng không tự tính tiền lương, không tự trừ lương khi KPI thấp. Việc trả lương dựa vào chính sách tiền lương riêng; đây là hệ thống cung cấp số liệu KPI đã được phê duyệt.')
h('2. Các phân hệ nghiệp vụ',1)
table(['Phân hệ','Yêu cầu cốt lõi'],[
 ('Đăng nhập & người dùng','Tạo/sửa/khóa tài khoản, đổi/reset mật khẩu, phân quyền và phạm vi quản lý.'),
 ('Danh mục công việc','CRUD mềm, phiên bản, trạng thái duyệt, 5 bộ phận; mô tả, đơn vị, độ phức tạp 1–5, điểm chuẩn.'),
 ('Nhân sự','Họ tên, DOB có thể trống, số điện thoại, email, chức danh, bộ phận, tình trạng.'),
 ('Chính sách KPI','Điểm tối thiểu mặc định/từng người-tháng; ngưỡng ABC tùy chỉnh, cần phê duyệt phiên bản.'),
 ('Giao việc hằng tuần','Chọn mã công việc hiệu lực; chọn người, kết quả, ca/khu vực, U, Q, thời hạn; chia điểm khi làm nhóm.'),
 ('Thực hiện và nghiệm thu','7 trạng thái, upload minh chứng nếu cần, 100/70/50/0, lý do trả lại, khiếu nại.'),
 ('KPI tháng','Tổng G/A/T; thưởng phạt; xếp loại; ngoại lệ; gửi duyệt và khóa tháng.'),
 ('Báo cáo & dashboard','Theo quyền, xu hướng, việc quá hạn; in PDF và xuất XLSX/CSV chính thức cho kế toán.'),
 ('Kiểm soát','Audit log, lịch sử phiên bản, sao lưu, không sửa kỳ cũ bằng ghi đè.')
],[1.6,5.1],8.7)
h('3. Phân quyền tác nhân',1)
table(['Vai trò','Xem / thao tác / duyệt'],[
 ('Nhân viên','Xem việc/kết quả/KPI của mình, cập nhật tiến độ, nộp minh chứng, gửi khiếu nại.'),
 ('Phụ trách bộ phận','Xem toàn danh mục; xem/điều phối/duyệt việc trong nhóm được gán; tổng hợp KPI tháng để trình.'),
 ('Lãnh đạo công ty','Xem toàn bộ 5 bộ phận; phê duyệt danh mục, điểm mục tiêu, ngoại lệ, KPI cuối tháng; ký phát hành báo cáo.'),
 ('Quản trị hệ thống','Quản lý toàn ứng dụng, tài khoản, phân quyền, cấu hình và dữ liệu; mọi sửa nhạy cảm đều có audit.')
],[1.7,5],9)
h('4. Công thức và khả năng tùy chỉnh',1)
p('Điểm chuẩn B = Độ phức tạp D × 2. Điểm giao mỗi người G = B × số đơn vị U × hệ số quy mô Q × tỷ phần S. Điểm đạt A = G × tỷ lệ nghiệm thu R. KPI tháng = MAX(0, 100 × tổng A / điểm tối thiểu T + MIN(10, thưởng được duyệt) − MIN(15, phạt được duyệt)).')
p('Theo nguồn hiện tại: Q = 1 / 1,5 / 2; R = 100% / 70% / 50% / 0%. Mặc định A từ 95, B từ 80 đến dưới 95, C dưới 80. Có thể tạo chính sách mới A từ 90, B từ 80 đến dưới 90, C dưới 80 nhưng phải duyệt ngày hiệu lực. Điểm lớn hơn 100 không mặc định bị cắt về 100.')
table(['Tình huống minh họa','Kết quả'],[
 ('SK.02: D=4, U=1, Q=1,5, S=100%, R=70%','B=8; G=12; A=8,4 điểm'),
 ('SK.01: D=5, U=1, Q=2, 2 người chia đều','Gói=20; giao mỗi người 10; không tính 40'),
 ('Tháng: T=100, tổng A=91,4, thưởng 3, phạt 1','KPI=93,4; loại B với chính sách 95/80'),
 ('Ngưỡng A=90, B=80, KPI đúng 90','Xếp A; KPI 89,99 xếp B'),
 ('Thiếu T đã duyệt hoặc có khiếu nại mở','Hiển thị dự kiến, KHÔNG chốt/xuất báo cáo chính thức')
],[4.25,2.45],8.8)
h('5. Quy trình hàng tuần và cuối tháng',1)
for x in [
 'Đầu tuần: người phụ trách chọn bộ phận và tuần ISO, chọn công việc từ danh mục, đặt U/Q, thời hạn, người nhận, tỷ phần chia điểm và công bố kế hoạch.',
 'Trong tuần: nhân viên nhận thông báo, xem công việc cá nhân, cập nhật tình trạng và tải tài liệu minh chứng nếu cần.',
 'Nghiệm thu: phụ trách trả lại để bổ sung hoặc duyệt mức 100/70/50/0; hệ thống tự tính điểm theo snapshot thời điểm giao.',
 'Khiếu nại: nhân viên đề xuất điều chỉnh; quản lý phản hồi; lãnh đạo chốt tranh chấp/ngoại lệ ảnh hưởng tháng.',
 'Cuối tháng: phụ trách kiểm tra điểm, T, ngoại lệ, gửi lãnh đạo; lãnh đạo duyệt và khóa; hệ thống xuất KPI chính thức gửi Kế toán.'
]:ul(x)
h('6. Dữ liệu demo có thể nhập ngay',1)
table(['Nguồn','Phạm vi nhập','Điểm cần lưu ý'],[
 ('Danh mục 64 mã','Đầy đủ mã, tên, mô tả, đơn vị, D, điểm, phạm vi, tiêu chuẩn nghiệm thu.','26 mã đã chốt từ trước; 38 mã còn trạng thái đề xuất/chờ duyệt.'),
 ('21 hồ sơ nhân sự','Mã, tên, bộ phận, chức danh; số điện thoại/email nếu có trong nguồn.','Không có ngày sinh; giữ trống. Không tự tạo tài khoản và mật khẩu.'),
 ('Mặc định KPI tháng','Khung chính sách 95/80, hệ số 1–1,5–2, nghiệm thu 0/50/70/100.','Điểm T của từng nhân viên và ngày bắt đầu thử được để trống.'),
 ('Bộ dữ liệu DEMO giả lập','Ví dụ tạo việc, nghiệm thu, báo cáo để kiểm thử.','Phải gắn nhãn DEMO, không gán thành kết quả KPI thật của 21 người.')
],[1.5,2.6,2.6],8.5)
h('7. Mô hình dữ liệu',1)
p('Nhóm bảng chính: departments, employees, app_users, user_roles, user_department_scopes, jobs, job_versions, kpi_policies, target_defaults, employee_month_targets, work_plans, work_packages, task_assignments, task_progress, evidence_files, task_reviews, appeals, exceptions, score_adjustments, monthly_report_versions, monthly_employee_scores, report_exports, audit_events. Thiết kế chi tiết trong `02_thiet_ke/03_DATA_MODEL.md` và `03_ky_thuat/03_DATABASE_POSTGRES.sql`.')
h('8. Bảo mật, báo cáo và kiểm soát dữ liệu',1)
for x in [
 'Phân quyền kiểm tra ở backend từng API và từng object; thay ID không đọc được việc/điểm/file người khác. Nguyên tắc tối thiểu quyền.',
 'Tệp minh chứng lưu private, URL tải chỉ cấp sau khi kiểm tra quyền; mật khẩu băm Argon2id, session an toàn, chống brute-force.',
 'Công việc đã giao và kỳ KPI đã khóa giữ snapshot; điều chỉnh sau phê duyệt tạo phiên bản thay thế, không thay dữ liệu lịch sử.',
 'Báo cáo kế toán là PDF/XLSX/CSV từ kỳ đã khóa, có mã phiên bản, người phê duyệt, thời điểm và dấu xác thực nội dung; không xuất ngày sinh, số điện thoại mặc định.'
]:ul(x)
h('9. Các quyết định còn phải chốt trước khi chạy thật',1)
table(['Ưu tiên','Điểm cần xác nhận'],[
 ('Bắt buộc','Phê duyệt 38 mã công việc còn ở trạng thái dự thảo và độ khó/điểm của chúng.'),
 ('Bắt buộc','Nhập và duyệt mức KPI tối thiểu từng người-tháng; chưa có thì không xếp loại chính thức.'),
 ('Bắt buộc','Chỉ định ai là phụ trách của từng bộ phận và ai là lãnh đạo ký duyệt.'),
 ('Bắt buộc','Kỳ bắt đầu thử 2 tháng; ngày hiệu lực của ABC; xử lý việc tuần giao hai tháng.'),
 ('Cấu hình','Thời hạn và thẩm quyền xử lý khiếu nại, danh mục vi phạm nghiêm trọng, nguyên tắc chia điểm khác chia đều.'),
 ('Ngoài phạm vi','Quy định thưởng/lương từ KPI nếu doanh nghiệp muốn gắn thu nhập; không tự xây trong MVP.')
],[1.1,5.6],8.8)
h('10. Bàn giao Claude Code và tiêu chí Done',1)
p('Sau khi giải nén bộ ZIP, mở Claude Code tại thư mục chứa CLAUDE.md. Gửi nội dung `05_ke_hoach/PROMPT_KHOI_DONG_CLAUDE_CODE.md`; triển khai theo `IMPLEMENTATION_BACKLOG.csv` và chạy `UAT_CASES.csv`. Các tệp Markdown là đặc tả chi tiết; SQL và OpenAPI là cơ sở triển khai backend; JSON/CSV làm seed thật.')
p('Chỉ xác nhận “Web App hoàn chỉnh” khi có source code thật, DB PostgreSQL, dữ liệu nhập 64 mã/21 người, 4 vai trò, giao việc/nghiệm thu/khóa tháng, PDF/XLSX/CSV và toàn bộ các testcase P0 pass. Bộ tài liệu hiện tại là đầu vào phát triển, không phải bản app đã lập trình.')

# Footer
foot=sec.footer.paragraphs[0];foot.text='KPI KHỐI VĂN PHÒNG  •  TÀI LIỆU PHÂN TÍCH THIẾT KẾ  •  BẢN DỰ THẢO';foot.alignment=WD_ALIGN_PARAGRAPH.CENTER
for rr in foot.runs:rr.font.name='Arial';rr.font.size=Pt(8);rr.font.color.rgb=RGBColor(110,127,140)
for pa in d.paragraphs:
 if pa.style.name.startswith('Heading'):pa.paragraph_format.keep_with_next=True
# Save
d.save(out)
print('saved',out, out.stat().st_size)
