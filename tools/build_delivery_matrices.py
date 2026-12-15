from pathlib import Path
import re,csv
BASE=Path(__file__).resolve().parents[1]
spec=(BASE/'01_nghiep_vu/01_BRD_SRS.md').read_text(encoding='utf-8')
items=[]
for line in spec.splitlines():
 if line.startswith('| FR-'):
  c=[x.strip() for x in line.strip().strip('|').split('|')]
  if len(c)==4 and re.fullmatch(r'FR-\d{3}',c[0]):items.append(dict(id=c[0],priority=c[1],requirement=c[2],acceptance=c[3]))
assert len(items)==55, ('SRS count mismatch',len(items))

def mapping(f):
 i=int(f[3:]);
 if i<=9: return 'UI-01/UI-18/UI-19/UI-26','/auth/* /admin/users/* /employees/*','AUTH/HR'
 if i<=20:return 'UI-20/UI-21/UI-22/UI-23','/catalog/* /kpi/policies/* /kpi/targets/*','CATALOG/POLICY'
 if i<=30:return 'UI-07/UI-08/UI-09/UI-03','/work-plans/* /tasks/* /me/tasks','WEEKLY_TASK'
 if i<=38:return 'UI-04/UI-10/UI-11/UI-06/UI-15/UI-16','/reviews/* /appeals/* /exceptions/* /evidence/*','REVIEW/APPEAL'
 return 'UI-02/UI-12/UI-13/UI-14/UI-24/UI-25','/monthly/* /dashboard/* /audit-events','MONTHLY/REPORT'

with (BASE/'05_ke_hoach/REQUIREMENTS_TRACEABILITY.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=['Requirement_ID','Priority','Requirement','Screen_ID','API_Group','UAT_ID','Source']);w.writeheader()
 for x in items:
  ui,api,cat=mapping(x['id']);w.writerow({'Requirement_ID':x['id'],'Priority':x['priority'],'Requirement':x['requirement'],'Screen_ID':ui,'API_Group':api,'UAT_ID':'UAT-'+x['id'],'Source':'01_nghiep_vu/01_BRD_SRS.md'})

stories=[]
for x in items:
 ui,api,epic=mapping(x['id'])
 stories.append(dict(Story_ID='ST-'+x['id'],Epic=epic,Priority=x['priority'],Title=x['requirement'],Acceptance_Criteria=x['acceptance'],Depends_On='BASE-02' if x['id'] not in ('FR-001','FR-005') else 'BASE-01',Test_ID='UAT-'+x['id'],Status='NOT_STARTED'))
infra=[('BASE-01','INFRA','P0','Khởi tạo Next.js + PostgreSQL + docker compose','Build app và database chạy qua compose','', 'UAT-INF-01'),('BASE-02','INFRA','P0','Migration schema PostgreSQL + seed idempotent','Seed chính xác 5 bộ phận/64 mã/21 hồ sơ, 38 draft','BASE-01','UAT-INF-02'),('BASE-03','SECURITY','P0','RBAC backend và audit trail','Không có IDOR, mọi thay đổi nhạy cảm ghi audit','BASE-02','UAT-SEC-01'),('BASE-04','INFRA','P0','Reference calculator + unit tests','So sánh tính điểm với Decimal reference; CI pass','BASE-01','UAT-KPI-01'),('BASE-05','INFRA','P1','Logging, monitoring, backup, restore','Test restore trên máy thử và sao lưu file','BASE-02','UAT-OPS-01'),('BASE-06','DELIVERY','P0','Tạo báo cáo PDF/XLSX/CSV từ snapshot LOCKED','Không export bản nháp như báo cáo kế toán','ST-FR-044','UAT-REP-03'),('BASE-07','SECURITY','P1','Chạy security audit/session/csrf/upload','Không lộ tệp khi đổi ID, không bypass login','BASE-03','UAT-SEC-02'),('BASE-08','DELIVERY','P1','README triển khai, e2e, sao lưu','Tài liệu có lệnh cài đặt, test, vận hành','BASE-05','UAT-OPS-02')]
with (BASE/'05_ke_hoach/IMPLEMENTATION_BACKLOG.csv').open('w',newline='',encoding='utf-8-sig') as f:
 fields=list(stories[0]);w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
 for id_,ep,p,ti,ac,dep,tid in infra: w.writerow(dict(Story_ID=id_,Epic=ep,Priority=p,Title=ti,Acceptance_Criteria=ac,Depends_On=dep,Test_ID=tid,Status='NOT_STARTED'))
 w.writerows(stories)

cases=[]
for x in items:
 ui,api,epic=mapping(x['id'])
 cases.append(dict(Test_ID='UAT-'+x['id'],Requirement_ID=x['id'],Priority=x['priority'],Role='ROLE_FROM_RBAC',Precondition='Đã đăng nhập đúng vai trò; dữ liệu seed/demo và chính sách tương ứng hợp lệ',Action=x['requirement'],Expected=x['acceptance'],Type='FUNCTIONAL',Status='NOT_RUN'))
extra=[
('UAT-INF-01','P0','Admin','Ứng dụng chưa khởi tạo','docker compose up và gọi healthcheck','Web+DB chạy, migration hợp lệ','DEPLOY'),
('UAT-INF-02','P0','Admin','Database trống','Chạy seed hai lần','5 bộ phận, 64 mã không trùng, 21 hồ sơ, 26 legacy approved, 38 draft','IMPORT'),
('UAT-SEC-01','P0','Employee','Hai người A/B có việc khác nhau','A thay ID B trong GET task/review/evidence','403/404, không rò rỉ nội dung/metadata','RBAC'),
('UAT-SEC-02','P0','Department Manager','Manager LT','Đọc KPI nhân viên BV, đọc catalog BV','KPI BV từ chối, catalog BV chỉ-đọc thành công','RBAC'),
('UAT-SEC-03','P0','Employee','Có quyền truy cập UI','Gọi thẳng API duyệt bằng POST','403, không cập nhật điểm','RBAC'),
('UAT-SEC-04','P0','Employee','Có file thuộc nhân viên khác','Mở signed URL hay GET /evidence/{id}','403; không trả file hoặc object_key','FILES'),
('UAT-SEC-05','P0','Admin','1 user có KPI lịch sử','Vô hiệu user','Không thể login; lịch sử/kỳ KPI không bị mất','SECURITY'),
('UAT-SEC-06','P0','Admin','Nguồn có phone/email, không có DOB','Import 21 hồ sơ','Phone giữ 0 đầu, DOB NULL; không public SĐT/email','PRIVACY'),
('UAT-CAT-01','P0','Department Manager','Job draft LET.07','Tạo nhiệm vụ tính KPI chính thức LET.07','409 UNAPPROVED_JOB trước khi duyệt','CATALOG'),
('UAT-CAT-02','P0','Leader','Job chưa duyệt','Phê duyệt phiên bản LET.07 rồi giao việc kỳ hợp lệ','Giao được; snapshot version mới lưu','CATALOG'),
('UAT-CAT-03','P0','Admin','Job version cũ đã dùng','Đổi D=4→3 ở danh mục','Gói cũ giữ điểm gốc, gói mới dùng version mới','VERSIONING'),
('UAT-KPI-01','P0','Manager','SK.02 D4 U1 Q1.5 share1','Nghiệm thu R70%','G=12; A=8.4','CALC'),
('UAT-KPI-02','P0','Manager','SK.01 D5 U1 Q2, 2 người chia 50%','Nghiệm thu người 1=100%, người 2=70%','Tổng điểm giao gói=20; G mỗi người=10; A=10 và 7','CALC'),
('UAT-KPI-03','P0','Manager','T=100 A=91.4 Bonus=3 Penalty=1','Lập bảng tổng hợp','KPI=93.4, B theo 95/80','CALC'),
('UAT-KPI-04','P0','Leader','Ngưỡng kỳ sau A90 B80','Kiểm tra điểm 79.99/80/89.99/90/108','C/B/B/A/A; không chồng 90','CALC'),
('UAT-KPI-05','P0','Manager','T chưa duyệt/0','Tính KPI tháng','Không xếp ABC, chặn khóa','BLOCKER'),
('UAT-KPI-06','P0','Manager','T90 G60 A60 do thiếu việc','Đề xuất khóa KPI','Hiện ngoại lệ cần quyết định, không tự gán C','EXCEPTION'),
('UAT-KPI-07','P0','Manager','Bonus20 Penalty20, T100 A100','Tính thử KPI','Giới hạn bonus 10 penalty 15, KPI=95','CALC'),
('UAT-KPI-08','P0','Manager','Q3 hoặc R0.6','Giao việc/duyệt','422 giá trị không thuộc chính sách','VALIDATION'),
('UAT-KPI-09','P0','Manager','Một tuần ca có 8 khách','Giao LET.01 1 ca','U=1, không nhân thành 8 lượt','ANTI_DUP'),
('UAT-KPI-10','P0','Manager','Đã nghiệm thu 1 nhiệm vụ','Nhấn approve lần 2 cùng Idempotency-Key','Không tạo thêm điểm/review mới trùng','ANTI_DUP'),
('UAT-KPI-11','P0','Manager','Một gói có 2 nhân viên','Đặt share 60% và 60%','422 INVALID_ALLOCATION, không publish','VALIDATION'),
('UAT-WEEK-01','P0','Manager','Kế hoạch tuần 04/01/2027','Giao việc cho user ngoài department_scope','403; không tăng số việc','RBAC'),
('UAT-WEEK-02','P0','Manager','Có 2 ca trùng người, mã, ca, khu vực','Publish kế hoạch','409 DUPLICATE_SHIFT_ASSIGNMENT hoặc chặn/cảnh báo có xử lý hợp lệ','ANTI_DUP'),
('UAT-REV-01','P0','Employee','Việc đang thực hiện','Gửi đề nghị hoàn thành','Trạng thái chờ nghiệm thu, không tự cộng điểm','REVIEW'),
('UAT-REV-02','P0','Employee','Review 70% đã nhận','Gửi khiếu nại','Có hồ sơ OPEN và chặn khóa kỳ liên quan','APPEAL'),
('UAT-REV-03','P0','Leader','Có khiếu nại OPEN','Duyệt và khóa kỳ','409 MONTH_NOT_READY','APPEAL'),
('UAT-REP-01','P0','Leader','Kỳ chưa có approved target','Approve-lock','409 với mã người và target chưa duyệt','REPORT'),
('UAT-REP-02','P0','Leader','Kỳ đủ điều kiện','Approve-lock, xuất PDF và XLSX','File kỳ/điểm/ABC hash nhất quán, có người duyệt','REPORT'),
('UAT-REP-03','P0','Manager','Kỳ mới DRAFT','Mở export chính thức cho kế toán','409 REPORT_NOT_LOCKED','REPORT'),
('UAT-REP-04','P0','Leader','Kỳ khóa đã có PDF','Phê duyệt hiệu chỉnh ngoại lệ sau khóa','Bản cũ giữ, bản version N+1, trace audit','VERSIONING'),
('UAT-REP-05','P0','Leader','Chuyển ngưỡng ABC vào kỳ mới','Xem kỳ cũ đã khóa','Xếp loại kỳ cũ giữ theo thresholds snapshot','VERSIONING'),
('UAT-OPS-01','P1','Admin','Đã có dữ liệu thử','Backup DB + file và restore','Khôi phục được file/điểm/phiên bản tương ứng','OPS'),
('UAT-OPS-02','P1','Admin','Ứng dụng build','Run lint/test/build/e2e','Báo cáo pass, có hướng dẫn lệnh triển khai','OPS'),
]
for tid,p,role,pre,action,expected,t in extra:
 cases.append(dict(Test_ID=tid,Requirement_ID='CROSS_CUTTING',Priority=p,Role=role,Precondition=pre,Action=action,Expected=expected,Type=t,Status='NOT_RUN'))
with (BASE/'04_kiem_thu/UAT_CASES.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(cases[0]));w.writeheader();w.writerows(cases)
print('Built',len(items),'req',len(stories)+len(infra),'backlog items',len(cases),'UAT cases')
