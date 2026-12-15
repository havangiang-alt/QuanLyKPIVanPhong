"""Generate 64-job demo catalog and 21 current employees from supplied Excel sources.
This is extraction only, not automated approval of draft KPI policy. Run locally.
"""
from pathlib import Path
import json,csv,re
import openpyxl
BASE=Path(__file__).resolve().parents[1]
src=BASE/'reference_private'
wb=openpyxl.load_workbook(src/'Danh_muc_KPI_5_bo_phan_64_cong_viec_MO_TA_CHUAN_HOA.xlsx',data_only=False)
rows=list(wb['01_DANH_MUC_64'].values)
assert len(rows)==65, f'Expected 64 jobs, got {len(rows)-1}'
depts={'Hành chính':'HC','Lễ tân':'LT','Tạp vụ':'TV','Nhà bếp':'BEP','Bảo vệ':'BV'}
records=[]
for r in rows[1:]:
 stt, dept, code, category,name,description,unit,nature,complexity,points,accept,evidence,exclusions,eligible,status=r
 assert dept in depts and code and 1<=complexity<=5
 approved = status=='ĐÃ CHỐT TRƯỚC - 26 MÃ'
 scope_confirmed = 'ĐÃ XÁC NHẬN PHẠM VI' in status or 'PHẠM VI HỒ SƠ ĐÃ XÁC NHẬN' in status
 records.append(dict(source_stt=stt,department_code=depts[dept],department_name=dept,code=code,category=category,name=name,component_description=description,unit=unit,nature=nature,complexity=complexity,base_points=complexity*2,acceptance=accept,evidence_guidance=evidence,exclusions=exclusions,eligible_positions=eligible,source_status=status,scope_confirmed=scope_confirmed,policy_approved=approved,enabled_for_official_kpi=approved,version=1))
assert len(records)==64 and len(set(r['code'] for r in records))==64
assert sum(x['policy_approved'] for x in records)==26
(BASE/'seed/public/jobs_64.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
with open(BASE/'seed/public/jobs_64.csv','w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(records[0]));w.writeheader();w.writerows(records)
(BASE/'seed/public/departments.json').write_text(json.dumps([dict(code=code,name=name) for name,code in depts.items()],ensure_ascii=False,indent=2),encoding='utf-8')
wb2=openpyxl.load_workbook(src/'Thong_tin_khoi_van_phong(1).xlsx',read_only=True,data_only=True)
emp=[]
for r in wb2.active.iter_rows(values_only=True):
 if len(r)<6 or not isinstance(r[1],int):continue
 index,name,role,phone,email=r[1:6]
 role=str(role).strip();name=str(name).strip();
 dept={'Hành chính':'HC','Lễ tân':'LT','Tạp vụ':'TV','Bảo vệ':'BV','Bếp Chính':'BEP','Phụ Bếp':'BEP'}.get(role)
 assert dept, f'Unknown role {role}'
 emp.append(dict(employee_code=f'NV{index:03d}',full_name=name,department_code=dept,job_title=role,date_of_birth='',phone=(str(phone).strip() if phone else ''),email=(str(email).strip().lower() if email else ''),manager_employee_code='',monthly_kpi_target='',account_status='NOT_CREATED',source='Thong_tin_khoi_van_phong(1).xlsx'))
assert len(emp)==21 and len(set(v['employee_code'] for v in emp))==21
assert [sum(x['department_code']==c for x in emp) for c in depts.values()]==[3,2,4,7,5]
with open(BASE/'seed/private/employees_21_from_source.csv','w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(emp[0]));w.writeheader();w.writerows(emp)
(BASE/'seed/public/kpi_policy_draft.json').write_text(json.dumps(dict(policy_code='KPI-KVP-PILOT',status='DRAFT_NOT_APPROVED',base_points_per_complexity=2,scale_factors=[1,1.5,2],acceptance_rates=[0,0.5,0.7,1],bonus_max=10,penalty_max=15,default_grading={'A':{'min':95,'max_exclusive':None},'B':{'min':80,'max_exclusive':95},'C':{'min':0,'max_exclusive':80}},per_employee_targets='REQUIRED_BUT_EMPTY',pilot_months=2),ensure_ascii=False,indent=2),encoding='utf-8')
print('Seed: 64 jobs (26 legacy approved/38 draft), 21 staff; DOB and min KPI target intentionally blank')
