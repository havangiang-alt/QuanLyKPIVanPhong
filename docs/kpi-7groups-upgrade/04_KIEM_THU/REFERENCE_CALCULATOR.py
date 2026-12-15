from decimal import Decimal, getcontext
getcontext().prec = 28
ALLOWED_GRADE = {0,50,70,100}
ALLOWED_SCALE = {Decimal('1'), Decimal('1.5'), Decimal('2')}
def pool(difficulty:int, scale:str) -> Decimal:
    assert isinstance(difficulty,int) and 1 <= difficulty <= 5
    q=Decimal(scale)
    assert q in ALLOWED_SCALE
    return Decimal(2*difficulty)*q
def earn(difficulty:int,scale:str,share:str,grade:int) -> Decimal:
    assert grade in ALLOWED_GRADE
    s=Decimal(share)
    assert Decimal('0') < s <= Decimal('1')
    return pool(difficulty,scale)*s*Decimal(grade)/Decimal('100')
def percent(earned:Decimal,target:Decimal) -> Decimal:
    if target <= 0: raise ValueError('UNAPPROVED_TARGET')
    return earned*Decimal(100)/target
def grade(earned:Decimal,target:Decimal,a_min:str,b_min:str,eligible=True):
    if not eligible: return 'UNDETERMINED'
    x=percent(earned,target)
    a,b=Decimal(a_min),Decimal(b_min)
    if not (a>b>=0):raise ValueError('INVALID_POLICY')
    return 'A' if x>=a else 'B' if x>=b else 'C'
