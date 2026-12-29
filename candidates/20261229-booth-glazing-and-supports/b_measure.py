from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('enable assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'analysis-native',pkg/'recipe',pkg,tools,tools/'tools']))
from b_check import compare,j,savej
r=compare(root/'before',root/'after')
for u,z in zip(r['after'],r['upper_glass']):
    assert z['mismatch']==0 and z['clear_peak_m']<.00004
    assert u['shared_uv'] and not u['edges']['interior']
    assert not any(u['unsupported_landing']) and u['stair_max_m']<.085
    assert all(not s['miss']for s in u['placements'].values())
    assert abs(u['placements']['south']['span'][1]-13.2142)<.00003
    assert abs(u['placements']['north']['span'][1]-19.7042)<.00003
    assert abs(u['placements']['head']['span'][1]-4.05)<.00003
    assert all(not s['head_miss']and not s['base_miss']for s in u.get('rails',[]))
    b=u['backing'];assert not b['no_backing']and not b['too_far']
    assert not b['native']['non_dark'] and not b['half']['non_dark']
    g=u['vault']
    assert not g['grounded_with_body'] and not g['same']['count']and not g['opposed']['count']
    assert not any(g['topology'].values())and g['parts']==1
    assert all(not t['lost'] for t in g.get('supports',[])+g.get('ridge',[]))
assert not u['backs'][0]
if (pkg/'winter-garden.json').is_file():assert j(pkg/'winter-garden.json')==r
else:savej(root/'winter-garden.json',r)
