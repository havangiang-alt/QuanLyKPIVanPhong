from pathlib import Path
import zipfile,csv,hashlib
BASE=Path(__file__).resolve().parents[1]
DEST=BASE.parent/'Bo_Phan_Tich_Thiet_Ke_KPI_5_Bo_Phan_Claude_Code_V3.zip'
files=[]
for p in BASE.rglob('*'):
 if not p.is_file():continue
 rel=p.relative_to(BASE)
 if 'qa' in rel.parts or p.name in {'contact.png'} or '__pycache__' in rel.parts or p.suffix=='.pyc':continue
 if p.name=='PACKAGE_FILES_SHA256.csv':continue
 files.append(p)
files.sort()
with (BASE/'PACKAGE_FILES_SHA256.csv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.writer(f);w.writerow(['relative_file','bytes','sha256'])
 for p in files:w.writerow([str(p.relative_to(BASE)),p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest()])
files.append(BASE/'PACKAGE_FILES_SHA256.csv')
with zipfile.ZipFile(DEST,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as z:
 for p in files:z.write(p,arcname=str(Path(BASE.name)/p.relative_to(BASE)))
with zipfile.ZipFile(DEST) as z:
 bad=z.testzip();assert bad is None,bad
 names=z.namelist()
 for req in ['CLAUDE.md','README_START_HERE.md','seed/public/jobs_64.json','seed/private/employees_21_from_source.csv','03_ky_thuat/03_DATABASE_POSTGRES.sql','04_kiem_thu/UAT_CASES.csv']:
  assert any(n.endswith(req) for n in names),req
print('PACKAGE_OK',DEST,'size',DEST.stat().st_size,'files',len(files))
