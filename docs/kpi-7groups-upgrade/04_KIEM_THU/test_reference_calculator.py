from decimal import Decimal
from REFERENCE_CALCULATOR import pool,earn,percent,grade

def test_work_examples():
    assert earn(4,'1.5','1',70)==Decimal('8.4')
    assert earn(4,'2','1',70)==Decimal('11.2')
    assert earn(5,'1','.5',100)==Decimal('5')
    assert earn(5,'1','.5',70)==Decimal('3.5')
def test_no_cap():
    assert percent(Decimal('110'),Decimal('100'))==Decimal('110')
    assert grade(Decimal('110'),Decimal('100'),'100','80')=='A'
def test_provisional_and_unapproved():
    assert grade(Decimal('100'),Decimal('100'),'100','80',False)=='UNDETERMINED'
    try: percent(Decimal(5),Decimal(0)); assert False
    except ValueError: pass
