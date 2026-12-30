"""Recompute the external pixel, foundation and control records on a verified replay."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve() for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from rock_survey import j,savej,run
res=run(root/'before',root/'after')
for l,item in enumerate(res['after']):
    h=item['common_grade']
    assert h['n']>350000 and not any(h[q]for q in ('miss','off_target','wrong_orientation'))
    for k,q in item['sample_regions'].items():
        if k in ('north_posts','south_approach_from_sky'):continue
        assert not any(q[x]for x in ('miss','off_target','wrong_orientation')),(l,k,q)
    for c in item['sample_regions']['north_posts']:assert c['miss']==0
b=res['outside']
assert not b['ray_back'] and not any(q['exact_back_hits']for q in b['views'])
for row in res['height_envelope']:
    assert row['after']['footprint_change_m2']<row['before']['footprint_change_m2']
ref=pkg/'contact.json'
if ref.exists():assert j(ref)==res
else:savej(root/'contact.json',res)
