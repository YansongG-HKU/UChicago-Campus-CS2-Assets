"""Measure supporting walls and the first opaque surface above local ground.
Do not conflate local datums, modelled ledges and geodetic observations."""
from geo import *
from ortho import project,raster
def dist(m):
    a=m.tri
    e=np.stack([a,np.roll(a,-1,axis=1)],axis=2)
    edge=e[:, :, 1]-e[:, :, 0]
    # Horizontal edges on wall panels above, for differentiating overhangs,
    # datum-bearing walls and floors from isolated hardware and points.
    height=np.ptp(a[:,:,2],axis=1)
    mask=(abs(edge[:,:,2])<.00015)&(np.max(a[:,:,2],axis=1)[:,None]-a[:,:,2]>.25)&(abs(m.n[:,2])[:,None]<.85)
    z=(a[:,:,2]+edge[:,:,2]*.5)[mask]
    length=np.linalg.norm(edge[mask],axis=1)
    def hist2(vals,wt):
        if len(vals)==0:return []
        v,idx=np.unique(np.round(vals*1000).astype(int),return_inverse=True)
        f=np.bincount(idx,weights=wt)
        return [[int(v[i]),round(float(f[i]),3)]for i in np.argsort(-f,kind='stable')[:9]]
    low=(abs(z)<.501)
    band=hist2(z[low],length[low])
    return dict(base_edges_mm_m=band,total_edges_below_0_5m=round(float(length[low].sum()),3),at_zero_within_1mm=round(float(length[abs(z)<.001].sum()),3))
def plan(m,step,N):
    t=m.t
    p=m.p.copy();p[:,2]*=-1
    Z,I=raster(p,t,N)
    ok=I>=0
    v=-Z[ok].astype('f8')
    scale=step*step
    def area(mask):return round(float(np.count_nonzero(mask)*scale),4)
    f=I[ok];cond=(m.n[f,2]<-.99)&(abs(v)<.501)
    bins,cnt=np.unique(np.round(v[cond]*1000).astype(int),return_counts=True)
    low=[[int(bins[i]),round(float(cnt[i]*scale),3)] for i in np.argsort(-cnt)[:10]]
    return dict(top10_horizontal_base_mm_m2=low,plan_m2=area(ok),touch_1mm_m2=area(abs(v)<.001),
        gap_1_to_5mm_m2=area((v>=.001)&(v<=.005)),gap_5_to_80mm_m2=area((v>.005)&(v<=.08)),
        gap_80_to_350mm_m2=area((v>.08)&(v<=.35)),under_5mm_m2=area(v<-.005),
        elevated_over_350mm_m2=area(v>.35),min_plan_m=round(float(v.min()),6),coverage_m=round(float(step),8))
def audit(d,k,N=928):
    meshes=[readmesh(d,k,i)for i in range(3)]
    u,s,o=project([(m.p,m.t)for m in meshes],0,90,N)
    out=[]
    for m,p in zip(meshes,u):
        r=dist(m);r['min_vertex_m']=round(float(m.p[:,2].min()),6)
        import types
        r.update(plan(types.SimpleNamespace(t=m.t,p=p,n=m.n),s,N))
        out.append(r)
    return out
def walk(d,basename,pat='.'):
    ret={}
    for k in sorted(j(d/'index.json')):
        if re.search(pat,k):
            ret[k]=audit(d,k)
            print(k,[(v['base_edges_mm_m'][:2],v['top10_horizontal_base_mm_m2'][:2])for v in ret[k]],flush=True)
    savej(basename,ret)
if __name__=='__main__':walk(P(sys.argv[1]),P(sys.argv[2]),*sys.argv[3:])
