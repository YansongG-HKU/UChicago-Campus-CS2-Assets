from review import j,save
from pathlib import Path
import numpy as np,sys
from collections import Counter
from guard8 import unsafe
from chart import area2
from PIL import Image
def study(root,dest):
    rows={}
    for k,r in sorted(j(root/'index.json').items()):
        sub=rows.setdefault(k,{})
        for n in r['final']:
            if not n.endswith('.fbx'):continue
            special=next((f for f in ['Win','Gls','Gra','Wat'] if n.endswith('_'+f+'.fbx')),'body')
            level=2 if '_LOD2' in n else 1 if '_LOD1'in n else 0
            with np.load(root/'cache'/k/(n+'.npz'))as m:q=m['uv'].astype('f8')
            S=4096
            if special=='body':
                im=root/'staged'/k/(n[:-4]+'_BaseColor.png')
                if not im.is_file():im=root/'staged'/k/(r['base']+'_BaseColor.png')
                with Image.open(im)as f:S=f.width
            a=area2(q)
            h=area2(q.astype('f2').astype('f8'))
            risk=unsafe(q)
            u,c=np.unique(q[risk],axis=0,return_counts=True)
            d=np.ptp(u,axis=1).max(1)*S
            sub[n]=dict(faces=len(q),role=special,LOD=level,map_size=S,fp32_zero=int(np.sum(a==0)),
                fp16_zero=int((h==0).sum()),fp16_reversed=int(np.sum(a*h<0)),at_risk=int(risk.sum()),
                unique=int(len(u)),repeat_max=int(c.max(initial=0)),small_chart=int(np.sum(d<1.1)),large_chart=int(np.sum(d>50)),
                donor_max=round(float(d.max(initial=0)),4))
    save(dest,rows)
if __name__=='__main__':study(*map(Path,sys.argv[1:3]))
