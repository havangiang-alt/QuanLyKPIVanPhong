import unittest, importlib.util, pathlib
spec=importlib.util.spec_from_file_location('calculator', pathlib.Path(__file__).with_name('REFERENCE_CALCULATOR.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
from decimal import Decimal
class KPIReferenceTests(unittest.TestCase):
    def test_assigned_and_approved(self):
        self.assertEqual(m.assigned_points(4,1,'1.5'),Decimal('12'))
        self.assertEqual(m.awarded_points('12','0.7'),Decimal('8.4'))
    def test_share(self):
        self.assertEqual(m.assigned_points(5,1,2,'0.5'),Decimal('10'))
    def test_month(self):
        s=m.calc_month('91.4','100','3','1')
        self.assertEqual(s['score'],Decimal('93.4'));self.assertEqual(s['grade'],'B')
    def test_configurable_thresholds(self):
        self.assertEqual(m.calc_month(90,100,a_min=90,b_min=80)['grade'],'A')
        self.assertEqual(m.calc_month('89.999',100,a_min=90,b_min=80)['grade'],'B')
        self.assertEqual(m.calc_month(80,100,a_min=90,b_min=80)['grade'],'B')
        self.assertEqual(m.calc_month('79.999',100,a_min=90,b_min=80)['grade'],'C')
        self.assertEqual(m.calc_month(105,100,a_min=90,b_min=80)['grade'],'A')
    def test_bonus_penalty_caps(self):
        self.assertEqual(m.calc_month(100,100,200,200)['score'],Decimal('95'))
    def test_empty_target(self):
        with self.assertRaisesRegex(ValueError,'TARGET_NOT_APPROVED'): m.calc_month(50,None)
        with self.assertRaisesRegex(ValueError,'TARGET_NOT_APPROVED'): m.calc_month(50,0)
    def test_bad_inputs(self):
        for values in [(6,1,1),(4,0,1),(4,1,3)]:
            with self.assertRaises(ValueError): m.assigned_points(*values)
        with self.assertRaises(ValueError): m.awarded_points(10,'.6')
        with self.assertRaises(ValueError): m.calc_month(90,100,a_min=80,b_min=80)
if __name__=='__main__': unittest.main()
