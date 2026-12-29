"""Retest every candidate back pixel in the 108 body-only views at the identical screen-space centre."""
from pathlib import Path as P
import sys,json
if not __debug__:raise SystemExit("assertions required")
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from seat_report import check_sides,readmesh,j,savej
def examine(key):
    out={}
    for label in ("before","after"):
        m=readmesh(root/label,key,2)
        r=check_sides(m,N=480,m=18,angles=(.5,6.,18.,36.,60.,84.))
        print(key,label,r['raw'],r['backs'])
        out[label]=r
        if label=="after":assert r["backs"]==0,r
    return out
result={key:examine(key)for key in j(pkg/"index.json")}
if (pkg/'grazing.json').is_file():assert j(pkg/'grazing.json')==result
else:savej(root/'grazing.json',result)
