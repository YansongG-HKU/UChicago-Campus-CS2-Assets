"""Check both reconstructed export roots and the Blender imports, including four steps and two pixel grids."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from reg_witness import run,j,savej,readmesh,R
from reg_section import rises
from reg_pixel import face_check,compare
before=root/'before';after=root/'after'
r=run(before,after)
r['baseline_pixels']=compare(before)
for name,d in [('before',before),('after',after)]:
    for l,item in enumerate(r[name]):
        item['deck_joints']=rises(readmesh(d,R,l),l)
for l,item in enumerate(r['after']):
    f=item['foot'];w=item['windows']
    assert f['n']>1029000 and not(f['miss']or f['off_target']or f['wrong_orientation'])
    assert all(abs(x)<.00002 for x in (f['low'],f['high']))
    for cut in item['deck_joints']:
        assert not cut['miss']and not cut['reverse']
        assert max(map(abs,cut['min_max_mm']))<(.003 if l==2 else .52)
    assert w['points'] in (4389440,2221208)
    assert not any(w[a]for a in ('no_support','rear_bad','near','distant','cooriented_front','below_7mm')),(l,w)
    assert not any(w['edges'][a]for a in ('probe_edges','return_edges','interior','deep'))
    for v in item['pairs'].values():
        assert not v['same'] and not v['loose']
        assert not any(v['topology'][a]for a in ('wrong_pair','repeated_triangles','collapsed_edges')),v
    if l<2:
        # Deliberately different azimuth and elevation grids on the two readbacks.
        a=readmesh(after,R,l)
        q=face_check(a,926,29,(.1,1.1,3.5,7.,15.,28.,47.,63.,79.,87.,89.95))
        print(l,'additional',q['hits'],q['verified_back_hits'],flush=True)
        assert not q['verified_back_hits'],q
        item['additional']=q
    else:assert not item['far_back']['hits']
    for v in item['screen']:assert not v['exact_back_hits'],(l,v['observations'][:5])
for e in r['envelope']:
    assert e['after']['high_return_m2']<7.0<e['before']['high_return_m2']
    assert e['after']['abs_height_integral_m3']<e['before']['abs_height_integral_m3']
dest=pkg/'contact.json'
if dest.exists():assert j(dest)==r
else:savej(root/'contact.json',r)
