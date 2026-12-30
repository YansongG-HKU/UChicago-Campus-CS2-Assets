"""Check the Blender exports and the physical assemblies after replay and regeneration."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from jc_probe import verify,j,savej
result=verify(root/'before',root/'after')
if (pkg/'contact.json').exists():assert j(pkg/'contact.json')==result
else:savej(root/'contact.json',result)
