"""Inspect the relationship between Blender's FBX split normals and the triangle plane."""
from pathlib import Path
import json,numpy as np,sys
def inspect(p,t,n):
    tri=p[t].astype('f8')
    a=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    area=np.linalg.norm(a,axis=1)
    ns=a/np.maximum(area[:,None],1e-30)
    cosine=np.einsum('ijk,ik->ij',n,ns)
    flipped=cosine.min(axis=1)<-1e-3
    return dict(min_cosine=round(float(cosine.min()),6),reversed_corners=int((cosine<-.001).sum()),
        grazing_corners=int(((cosine>=-.001)&(cosine<.03)).sum()),reversed_all=int((cosine.max(1)<-.001).sum()),
        reversed_face_area_m2=round(float(area[flipped].sum()*.5),4),reversed_faces=int(flipped.sum()),
        count=len(t))
def main(cache,out):
    results={}
    for f in sorted(cache.glob('*/*/*.fbx.npz')):
        with np.load(f) as d:res=inspect(d['p'],d['t'],d['n'])
        results[f.relative_to(cache).as_posix()[:-4]]=res
    out.write_text(json.dumps(results,indent=1)+'\n')
    print(len(results),sum(x['reversed_faces']>0 for x in results.values()),sum(x['reversed_faces'] for x in results.values()))
    for k,m in sorted(results.items(),key=lambda x:-x[1]['reversed_face_area_m2'])[:30]:print(k,m['reversed_faces'],m['reversed_all'],m['reversed_face_area_m2'])
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
