"""Measure both transitions in the re-rendered diagnostic views."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from geo import j,savej
from score import screen,compare,read
import numpy as np
m={}
for k,views in j(pkg/'cameras.json').items():
 for tag in views:
    folder=root/'renders'/k/tag
    src=[read(folder/(h+'.png'))for h in ('old0','old1','trial1','old2')]
    m[tag]={}
    for size in [96,160,240,384]:
        a,b,c,d=[screen(x,size)for x in src]
        m[tag][str(size)]=[compare(x,y)for x,y in ((a,b),(a,c),(b,d),(c,d))]
if (pkg/'screen.json').is_file():assert j(pkg/'screen.json')==m
else:savej(root/'screen.json',m)
for field in ['mae','ssim_luma']:
 print(field, np.round(np.mean([[x[field]for x in v['160']]for v in m.values()],axis=0),5).tolist())
