from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('enable assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'analysis-native',pkg/'recipe',pkg,tools,tools/'tools']))
from rk_check import compare,j,savej,R,E
r=compare(root/'before',root/'after')
for k in (R,E):
    for l,q in enumerate(r[k]['after']):
        assert q['ground_delta_m2']<.0001 and not q['unroofed']and not q['ground']['wrong'] and not q['ground']['miss']
        assert q['uv_equal'] and not q['trim_above_mm']and not q['edges']['interior']
        z=q['window']
        assert not z['miss']and not z['offset_or_normal']
        assert all(z[t]['beyond_4']==0 for t in ['f4','f2'])
        if l==2:assert not z['f2']['peak_error'] and not z['f4']['peak_error']and q['triangles'][0]<=500
        for name,m in q['checks'].items():
            assert not any(m.get(f,0)for f in ('miss','wrong','blocked','open_front_reverse')),(k,l,name,m)
            if name.startswith('seat'):assert m['contact']>=620
            if name.startswith('cross'):assert m['contact']>=400
            if name.startswith('gable')and l==2:assert m['flush']==m['n']
        print(k,l,'checked',q['ground']['n'],z['n'],sum(x['n']for x in q['checks'].values()),flush=True)
if (pkg/'landings.json').is_file():assert j(pkg/'landings.json')==r
else:savej(root/'landings.json',r)
