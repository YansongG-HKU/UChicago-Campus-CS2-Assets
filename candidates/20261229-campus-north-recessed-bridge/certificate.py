"""Check the Blender exports and the physical assemblies after replay and regeneration."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from cn_final import validate,j,savej
result=validate(root/'before',root/'after',root/'solo',root/'paired',pkg.parent/'20261228-baker-entrance-and-folds'/'fixed'/'placement-metres.json')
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
