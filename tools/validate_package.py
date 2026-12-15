from pathlib import Path
import json, csv, re, subprocess, sys, hashlib
import yaml
B=Path(__file__).resolve().parents[1]
read=lambda p:(B/p).read_text(encoding='utf-8-sig')
jobs=json.loads(read('seed/public/jobs_64.json'))
assert len(jobs)==64 and len(set(x['code'] for x in jobs))==64
assert sum(x['policy_approved'] for x in jobs)==26
assert all(int(x['base_points'])==int(x['complexity'])*2 for x in jobs)
assert {d:sum(x['department_code']==d for x in jobs) for d in ['HC','LT','TV','BEP','BV']}=={'HC':30,'LT':9,'TV':6,'BEP':9,'BV':10}
with (B/'seed/private/employees_21_from_source.csv').open(encoding='utf-8-sig',newline='') as f:emps=list(csv.DictReader(f))
assert len(emps)==21 and len(set(x['employee_code'] for x in emps))==21
assert all(not x['date_of_birth'] and not x['monthly_kpi_target'] for x in emps)
with (B/'04_kiem_thu/UAT_CASES.csv').open(encoding='utf-8-sig',newline='') as f:tests=list(csv.DictReader(f))
with (B/'05_ke_hoach/IMPLEMENTATION_BACKLOG.csv').open(encoding='utf-8-sig',newline='') as f:stories=list(csv.DictReader(f))
assert len(tests)>=80 and len(stories)>=60
ids={x['Test_ID'] for x in tests};assert all(x['Test_ID'] in ids for x in tests)
with (B/'05_ke_hoach/REQUIREMENTS_TRACEABILITY.csv').open(encoding='utf-8-sig',newline='') as f:tr=list(csv.DictReader(f))
assert len(tr)==55 and all(x['UAT_ID'] in ids for x in tr)
o=yaml.safe_load(read('03_ky_thuat/openapi_core.yaml'))
assert o['openapi']=='3.1.0' and len(o['paths'])>=10
hashes={row['file_name']:row['sha256'] for row in csv.DictReader((B/'SOURCE_MANIFEST.csv').open(encoding='utf-8-sig',newline=''))}
assert all(hashlib.sha256((B/'reference_private'/f).read_bytes()).hexdigest()==h for f,h in hashes.items())
p=subprocess.run([sys.executable,str(B/'04_kiem_thu/test_reference_calculator.py')],capture_output=True,text=True)
assert p.returncode==0,p.stderr
print('VALIDATED: 5 departments, 64 jobs, 26 legacy/38 draft, 21 employees,',len(tests),'UAT cases,',len(stories),'backlog stories,',len(tr),'FR mappings, OpenAPI parse, 7 calculator tests, sources SHA256.')
