"""Reference business formula - independent of chosen Web App stack.
Only computes, does not approve a KPI target, policy, or result.
Use decimal strings for all inputs. Tests should mirror this reference.
"""
from decimal import Decimal, ROUND_HALF_UP

ALLOWED_Q = {Decimal('1'), Decimal('1.5'), Decimal('2')}
ALLOWED_R = {Decimal('0'), Decimal('0.5'), Decimal('0.7'), Decimal('1')}

def dec(x):
    return Decimal(str(x))

def assigned_points(complexity, units, scale, share=1, point_factor=2):
    d, u, q, s, f = map(dec, (complexity, units, scale, share, point_factor))
    if d not in set(map(Decimal, range(1, 6))): raise ValueError('COMPLEXITY_INVALID')
    if u <= 0: raise ValueError('UNITS_INVALID')
    if q not in ALLOWED_Q: raise ValueError('SCALE_INVALID')
    if not Decimal('0') < s <= Decimal('1'): raise ValueError('ALLOCATION_INVALID')
    if f <= 0: raise ValueError('POINT_FACTOR_INVALID')
    return d*f*u*q*s

def awarded_points(assigned, rate):
    r=dec(rate)
    if r not in ALLOWED_R: raise ValueError('ACCEPTANCE_RATE_INVALID')
    return dec(assigned)*r

def calc_month(awarded, target, bonus=0, penalty=0, bonus_cap=10, penalty_cap=15, a_min=95, b_min=80):
    if target is None: raise ValueError('TARGET_NOT_APPROVED')
    total, t = dec(awarded), dec(target)
    if t <= 0: raise ValueError('TARGET_NOT_APPROVED')
    bm, pm, bonus, penalty = map(dec, (bonus_cap,penalty_cap,bonus,penalty))
    if total<0 or min(bonus,penalty,bm,pm)<0: raise ValueError('NEGATIVE_INPUT')
    aa, bb = dec(a_min), dec(b_min)
    if not aa > bb >= 0: raise ValueError('GRADE_THRESHOLDS_OVERLAP')
    raw = Decimal('100')*total/t
    score = max(Decimal('0'),raw+min(bm,bonus)-min(pm,penalty))
    grade='A' if score>=aa else ('B' if score>=bb else 'C')
    return dict(raw=raw, score=score, grade=grade,
                shown_score=score.quantize(Decimal('.01'),rounding=ROUND_HALF_UP))

if __name__ == '__main__':
    print('SK.02 example: G', assigned_points(4,1,1.5), 'A', awarded_points(12,0.7))
    print('month example',calc_month('91.4',100,3,1))
