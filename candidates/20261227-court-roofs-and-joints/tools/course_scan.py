"""Find detached horizontal diamond-section stone courses. Do not infer a defect from shape alone."""
import numpy as np
from pathlib import Path
from review import j,save
from rays import Mesh
from components import components
import sys,re
def ridges(m):
    G=[g for g in components(m.p,m.t,.0001)if len(g)==12]
    if not G:return []
    F=m.tri[np.array(G)].reshape(-1,36,3)
    delta=np.ptp(F,1)
    can=np.where((delta[:,2]>.065)&(delta[:,2]<.5)&(np.max(delta[:,:2],axis=1)>.35))[0]
    result=[]
    for i in can:
        g=G[i];V=F[i];H=delta[i,2]
        end=m.n[g][abs(m.n[g,2])<1.e-4]
        if len(end)!=4 or min(abs(end@end[0]))<.9999:continue
        t=np.r_[end[0,:2],0.]
        n=t[[1,0,2]]*[1.,-1.,0.]
        L=np.ptp(V@t)
        if abs(np.ptp(V@n)-H)>.00015 or L<H*1.4:continue
        c=(V.min(0)+V.max(0))*.5
        r=(abs((V-c)@n)+abs(V[:,2]-c[2]))
        if np.max(abs(r-.5*H))>.00015:continue
        good=abs((V-c)@t)>.5*L-.0002
        if not good.all():continue
        result.append((g,c,t,n,H,L))
    return result
def inspect(m):
    found=ridges(m)
    if not found:return []
    g,c,t,n,h,l=map(np.asarray,zip(*found))
    probe=c[:,None]+t[:,None]*l[:,None,None]*np.linspace(-.475,.475,33)[None,:,None]
    rows=[]
    for N in [n,-n]:
        D=np.broadcast_to(N[:,None],probe.shape)
        samples=[]
        for shift in (0.,-.003,.003):
            pts=probe+(h*.5+.00025)[:,None,None]*D+[0.,0.,shift]
            f,d,_=m.cast(pts.reshape(-1,3),D.reshape(-1,3))
            a=d.reshape(len(g),-1)+.00025
            samples.append(a)
        rows.append(np.minimum.reduce(samples))
    dist=np.stack(rows,1);med=np.median(dist,axis=2)
    candidates=[]
    for i in range(len(g)):
        a=int(med[i].argmin());N=n[i]*(1-2*a);d=dist[i,a]
        def mm(v):return [round(float(k),5) if np.isfinite(k)else None for k in v]
        candidates.append(dict(start=int(g[i].min()),center=mm(c[i]),direction=mm(N),length=round(float(l[i]),5),
           width=round(float(h[i]),5),range_m=mm(np.percentile(d,[0,25,50,75,100],method="nearest")),
           hits_at_40mm=int((abs(d-.04)<.0003).sum()),hits_at_0to65mm=int((d<.065).sum()),
           opposite_m=mm([med[i,1-a]])[0]))
    return candidates
def audit(root,dest,rx='.'):
    for k,row in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        dst=dest/(k+'.json')
        if not dst.exists():
            v=[inspect(Mesh.read(root/'cache'/k/(row['base']+s+'.fbx.npz')))for s in ('','_LOD1','_LOD2')]
            save(dst,v)
        v=j(dst)
        if any(v):print(k,*[len(q)for q in v],*[sum(1 for r in q if r['hits_at_40mm']>16)for q in v],flush=True)
if __name__=='__main__':audit(*map(Path,sys.argv[1:3]),*sys.argv[3:])
