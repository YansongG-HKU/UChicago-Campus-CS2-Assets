"""Recast the two alternative imports, including the transparent layers as physical surfaces."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'analysis-native',pkg/'recipe',pkg,tools,tools/'tools']))
from m_wall_q import *
from m_readout import show
from uv_match import canonical
from vertex_move import pierce
from planeaudit import test
report={}
for name in ['before','after']:
    out=targets(root/name)
    show(name,out)
    for l,v in enumerate(out):
        b=readmesh(root/name,K,l)
        g=readmesh(root/name,K,l,'_Gls')
        if g is None:continue
        v['glass_topology']=topology(g.p,g.t)
        v['glass_plane_intersections']={x:r['count'] for x,r in test(g).items()}
        v['crossings']=pierce(b.tri,g)
        if name=='after':
            a=readmesh(root/'before',K,l,'_Gls')
            assert not (canonical(a.uv)-canonical(g.uv))
            assert v['crossings']['body_edges']<report['before'][l]['crossings']['body_edges']
    report[name]=out
for l,x in enumerate(report['after']):
    top=x['roof']
    assert top['total']['low_10cm']==top['total']['high_20cm']==x['sole']['not_ground']==0
    assert all(r['past_inside']==0 for r in top['side'])
    assert all(r['down']==0 for r in x['sides']+[x['doors']])
    assert all(r['beyond_40cm']==0 for r in x['diagonal'])
    assert x['contact']['all_layers'][0]['above']==x['contact']['cap_height_misses']==0
    if not l:assert len(x['contact']['door'])==4 and all(r['live']>150 and not r['bad']for r in x['contact']['door'])
if (pkg/'junction.json').is_file():assert j(pkg/'junction.json')==report
else:savej(root/'junction.json',report)
