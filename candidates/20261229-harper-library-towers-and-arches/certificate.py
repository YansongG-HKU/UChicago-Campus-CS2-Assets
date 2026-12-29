"""Probe the deliveries on disk. Re-evaluate quantization and silhouette exceptions."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from hsurvey import run,j,savej
r=run(root/'before',root/'after')
for l,item in enumerate(r['after']):
    c=item['common']
    assert c['n']>730000 and not (c['miss'] or c['off_target'] or c['wrong_orientation'])
    w=item['panes']
    assert not any(w[a]for a in ('no_wall','more_than_25mm','less_than_2mm','back','other_face_in_front_20mm'))
    assert w['points']>100000 and not w['edges']['return_edges'] and not w['edges']['interior']
    for name,v in item['roofs'].items():
        assert not v['miss'] and not v['wrong_orientation'],(l,name,v)
        if name=='porch':
            assert v['off_target']==(24,24,0)[l] and v['high']<5.4
        else:assert not v['off_target'],(l,name,v)
    for v in item['exact_visibility']:assert v['exact_back_hits']==0
    for v in item['faces'].values():
        assert not v['same']and not v['disconnected']
        assert not any(v['topology'][a]for a in ('wrong_pair','repeated_triangles','collapsed_edges'))
for e in r['envelope']:
    for name in ('high_return_m2','footprint_change_m2','abs_height_integral_m3'):assert e['after'][name]<e['before'][name]
dest=pkg/'contact.json'
if dest.exists():assert j(dest)==r
else:savej(root/'contact.json',r)
