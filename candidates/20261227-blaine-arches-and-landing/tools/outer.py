"""Compare the projected extent of all FBX tiers, with transparent geometry treated as area only."""
from pathlib import Path
import sys,re,json
from transition import read,analyze
import numpy as np
def merged(files):
    t=[];p=[];n=0
    for f in files:
        v,a=read(f)
        p.append(v);t.append(a+n);n+=len(v)
    return np.vstack(p),np.vstack(t)
def meshes(root,k,rec):
    items=[]
    for i in range(3):
        paths=[root/k/(n+'.npz') for n in rec['final'] if n.endswith('.fbx') and (1 if '_LOD1' in n else 2 if '_LOD2' in n else 0)==i]
        items.append(merged(paths))
    return items
def main(root,index,out,regex):
    d=json.loads(index.read_text())
    for k,row in sorted(d.items()):
        if not re.search(regex,k):continue
        dest=out/(k+'.json')
        if dest.exists():continue
        a=analyze(meshes(root,k,row))
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(json.dumps(a,indent=1)+'\n')
        print(k,[min(v['iou'][i] for v in a['views']) for i in (0,1)],a['roof'][1]['delta_gt_1m_m2'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),sys.argv[4])
