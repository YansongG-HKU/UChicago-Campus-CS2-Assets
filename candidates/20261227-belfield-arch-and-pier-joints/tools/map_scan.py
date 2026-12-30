"""Probe the negative tangent Z hemisphere only at live UV chart locations."""
from pathlib import Path
import sys,json,hashlib
from PIL import Image
import numpy as np
from ortho import raster
def masks(q,S):
    p=q.reshape(-1,2)
    t=np.arange(len(p),dtype='i4').reshape(-1,3)
    u=np.column_stack([p*S,[0.]*len(p)])
    z,ids=raster(u,t,S)
    return (ids>=0)[::-1]
def screen(path,files):
    img=np.asarray(Image.open(path))
    S=img.shape[0];assert img.shape[1]==S and img.shape[2]>=3
    neg=img[:,:,2]<127
    info=dict(size=S,minimum_blue=int(img[:,:,2].min()),negative_possible=int(neg.sum()),covered_neg=0)
    if not neg.any():return info
    keep=[]
    for f in files:
        with np.load(f) as d:keep.append(d['uv'].astype('f8'))
    uv=np.concatenate(keep)
    coverage=masks(uv,S)
    m=coverage&neg
    sample=img[m,:3].astype('f8')
    length=np.linalg.norm((sample-127.5)/127.5,axis=1)
    info.update(covered_neg=int(m.sum()),covered_total=int(coverage.sum()),covered_blue0=int((sample[:,2]==0).sum()),
                near_axis=int((np.linalg.norm(sample[:,:2]-127.5,axis=1)<10).sum()),neutral_black=int((sample.max(1)==0).sum()),
                within_004=int((abs(length-1)<.04).sum()))
    if m.any():info['examples']=sample[::max(1,len(sample)//6)].astype(int).tolist()[:6]
    return info

def main(src,cache,index,out):
    rows=json.loads(index.read_text());report={}
    for k,row in rows.items():
        for lod in ('','_LOD2'):
            name=row['base']+lod+'_Normal.png'
            f=src/k/name
            records=json.loads((cache/k/'reopen.json').read_text())
            files=[cache/k/(n+'.npz') for n,rr in records.items() if name in rr['images'] or n in ([row['base']+lod+'.fbx'] if lod else [row['base']+'.fbx',row['base']+'_LOD1.fbx'])]
            result=screen(f,files)
            result['source_sha']=hashlib.sha256(f.read_bytes()).hexdigest()
            report[k+'/'+name]=result
            if result['covered_neg']:print(k,lod,result['covered_neg'],result['near_axis'],result['neutral_black'],result['within_004'],result.get('examples',[None])[0],flush=True)
    out.write_text(json.dumps(report,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
