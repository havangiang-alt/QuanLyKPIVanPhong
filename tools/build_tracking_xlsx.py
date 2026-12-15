from pathlib import Path
import csv,json
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment,Border,Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter
B=Path(__file__).resolve().parents[1]
readcsv=lambda p:list(csv.DictReader((B/p).open(encoding='utf-8-sig',newline='')))
fr=readcsv('05_ke_hoach/REQUIREMENTS_TRACEABILITY.csv')
ua=readcsv('04_kiem_thu/UAT_CASES.csv')
bl=readcsv('05_ke_hoach/IMPLEMENTATION_BACKLOG.csv')
jobs=json.loads((B/'seed/public/jobs_64.json').read_text(encoding='utf-8'))
W=Workbook();overview=W.active;overview.title='00_Tong_quan'
sections=[('01_Yeu_cau_55',fr),('02_UAT_89',ua),('03_Backlog_63',bl)]
for title,rows in sections:
 s=W.create_sheet(title);headers=list(rows[0]);s.append(headers)
 for row in rows:s.append([row.get(k,'') for k in headers])
 s.freeze_panes='A2';s.auto_filter.ref=f'A1:{get_column_letter(len(headers))}{len(rows)+1}';s.sheet_view.showGridLines=False
 for cell in s[1]:cell.fill=PatternFill('solid',fgColor='173D57');cell.font=Font(name='Arial',bold=True,color='FFFFFF',size=10);cell.alignment=Alignment(wrap_text=True,vertical='center')
 s.row_dimensions[1].height=33
 for i,row in enumerate(s.iter_rows(min_row=2),2):
  for c in row:
   c.font=Font(name='Arial',size=9,color='333F4D');c.alignment=Alignment(vertical='top',wrap_text=True)
   if i%2==0:c.fill=PatternFill('solid',fgColor='F1F6FA')
  s.row_dimensions[i].height=34
 for ci,key in enumerate(headers,1):
  width=12 if 'ID' in key or key in ('Priority','Status','Type','Role','Source') else 28
  if key in ('Requirement','Expected','Action','Acceptance_Criteria','Title','Precondition'):width=56
  s.column_dimensions[get_column_letter(ci)].width=width
 if 'Status' in headers:
  col=get_column_letter(headers.index('Status')+1)
  dv=DataValidation(type='list',formula1='"NOT_STARTED,IN_PROGRESS,DONE,BLOCKED,NOT_RUN,PASS,FAIL"',allow_blank=False)
  dv.error='Chọn trạng thái hợp lệ';dv.errorTitle='Trạng thái không hợp lệ';dv.showErrorMessage=True
  s.add_data_validation(dv);dv.add(f'{col}2:{col}{len(rows)+1}')
  for row in s.iter_rows(min_row=2):row[headers.index('Status')].font=Font(name='Arial',size=9,color='1665A5')
# catalog
s=W.create_sheet('04_Danh_muc_64')
headers=['Bộ phận','Mã','Tên công việc','Đơn vị','Độ khó','Điểm chuẩn','Trạng thái','Mô tả thành phần']
s.append(headers)
for j in jobs:s.append([j['department_name'],j['code'],j['name'],j['unit'],j['complexity'],j['base_points'],'ĐÃ CHỐT' if j['policy_approved'] else 'CHỜ DUYỆT',j['component_description']])
s.freeze_panes='C2';s.auto_filter.ref=f'A1:H{len(jobs)+1}';s.sheet_view.showGridLines=False
for c in s[1]:c.fill=PatternFill('solid',fgColor='173D57');c.font=Font(name='Arial',bold=True,color='FFFFFF');c.alignment=Alignment(wrap_text=True)
for row in s.iter_rows(min_row=2):
 for c in row:c.alignment=Alignment(wrap_text=True,vertical='top');c.font=Font(name='Arial',size=9)
 if row[6].value=='CHỜ DUYỆT':row[6].fill=PatternFill('solid',fgColor='FFF0D8');row[6].font=Font(name='Arial',size=9,color='B66C09',bold=True)
for i,w in enumerate([17,15,48,26,12,12,19,85],1):s.column_dimensions[get_column_letter(i)].width=w
for i in range(2,len(jobs)+2):s.row_dimensions[i].height=48
# overview
ov=[('BỘ TÀI LIỆU PHÂN TÍCH THIẾT KẾ KPI V3',''),('Dùng với Claude Code để xây Web App quản lý KPI 5 bộ phận',''),('Nhóm bộ phận','5'),('Mã công việc',str(len(jobs))),('Mã kế thừa đã chốt',str(sum(x['policy_approved'] for x in jobs))),('Mã dự thảo chờ duyệt',str(sum(not x['policy_approved'] for x in jobs))),('Số hồ sơ nhân sự nguồn','21'),('Yêu cầu chức năng',str(len(fr))),('Tình huống UAT',str(len(ua))),('Hạng mục backlog',str(len(bl))),('Trạng thái triển khai','CHƯA LẬP TRÌNH - CHƯA CHẠY UAT'),('Lưu ý','Số điểm KPI tối thiểu từng người và tháng chưa được nhập/duyệt; không tự gán.'),('Bảo mật','Thông tin liên hệ nhân sự thật chỉ ở seed/private, không ở file theo dõi này.')]
for a,b in ov:overview.append([a,b])
overview.column_dimensions['A'].width=38;overview.column_dimensions['B'].width=86;overview.sheet_view.showGridLines=False
for i in range(1,3):
 for c in overview[i]:c.fill=PatternFill('solid',fgColor='173D57');c.font=Font(name='Arial',size=14 if i==1 else 10,bold=True,color='FFFFFF')
 overview.row_dimensions[i].height=38 if i==1 else 28
for row in overview.iter_rows(min_row=3):
 for c in row:c.font=Font(name='Arial',size=11);c.alignment=Alignment(wrap_text=True)
 if row[0].row%2==0:
  for c in row:c.fill=PatternFill('solid',fgColor='EFF5F9')
 overview.row_dimensions[row[0].row].height=29
out=B/'05_ke_hoach/MA_TRAN_BUILD_UAT_64_VIEC.xlsx';W.save(out)
print('Saved',out,out.stat().st_size)
