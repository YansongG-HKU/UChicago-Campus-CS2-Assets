"""Check the Blender exports and the physical assemblies after replay and regeneration."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from stone_fit import verify,j,savej
result=verify(root/'before',root/'after')
if (pkg/'contact.json').exists():assert j(pkg/'contact.json')==result
else:savej(root/'contact.json',result)
# Directory names segregate the per-asset records, including 0.json and 1.json.
from hashlib import sha256
import json
known=j(pkg/'operation-digests.json')
records={}
for f in (root/'generation').glob('*/records/**/*.json'):
    rel=f.relative_to(root/'generation').as_posix().replace('/records/','/')
    ref=pkg/'operations'/rel
    assert j(f)==j(ref),rel
    records[rel]=sha256(ref.read_bytes()).hexdigest()
assert records==known
from geo import *
for k in sorted(known_k for known_k in j(pkg/'index.json')):
    before,after=[readmesh(root/d,k,2)for d in ['before','after']]
    assert np.array_equal(before.p,after.p) and np.array_equal(before.t,after.t)
    assert not result[k]['after']['planes']
from shared_origin import inspect,common
if all('Chicago/'+k in result for k in ('GreenHall','KellyHall')):
    placements=common('GreenHall','KellyHall')
    data=inspect(root/'after',placements)
    data=json.loads(json.dumps(data))
    if (pkg/'pair.json').exists():assert j(pkg/'pair.json')==data
    else:savej(root/'pair.json',data)
    print('pair',[[a[n]for n in ('back','over1m','through')]for a in data['summary']],flush=True)
