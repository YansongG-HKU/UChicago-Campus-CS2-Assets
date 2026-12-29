"""Sample alpha-aware backs above/below a horizontal plane in the local authoring frame. Include all tagged layers in opaque occlusion as a separate statistic."""
from below_views import *
def rows(d,k,l,N=448,m=12,el=(1.,8.,28.,55.,84.)):
    a=readmesh(d,k,l)
    parts=[(t,b)for t in TAGS[1:] if (b:=readmesh(d,k,l,t))is not None]
    items=[(a.p,a.t)]+[(b.p,b.t) for t,b in parts]
    alpha=texture_a(d,k,l)
    rows=[];hits=0;raw=0;ties=0;hidden=0
    for e in el:
      for az in np.arange(m)*(360./m):
        ps,step,origin=project(items,az,e,N)
        v=axes(az,e)[:,2]
        z,i=cast(ps[0],a,N,alpha)
        hit=(i>=0)&((a.n@v)[i]<-1.e-5)
        hits+=int((i>=0).sum());raw+=int(hit.sum())
        if not hit.any():continue
        f,j=cast(ps[0],a,N,alpha,cull=1)
        ties+=int(np.sum(hit&(f>=z-.00002)))
        active=hit&(f<z-.00002)
        if not active.any():continue
        for p,(tag,b) in zip(ps[1:],parts):
            z1,_=cast(p,b,N,None,cull=1)
            f=np.maximum(z1,f)
        hidden+=int(np.sum(active&(f>=z-.00002)))
        valid=active&(f<z-.00002);y,x=np.where(valid)
        if not len(y):continue
        ix=i[valid]
        t=ps[0][a.t[ix],:2]
        mat=np.concatenate((t,np.ones((*t.shape[:2],1))),axis=2).transpose(0,2,1)
        w=np.linalg.solve(mat,np.c_[x+.5,y+.5,np.ones(len(x))][:,:,None])[:,:,0]
        p=np.einsum('ni,nij->nj',w,a.tri[ix])
        r=np.broadcast_to(v,(len(ix),3))
        rows.append(np.c_[p,r,ix,np.full(len(ix),az),np.full(len(ix),e),~np.isfinite(f[valid]),x,y,z[valid]-f[valid]])
    obs=np.vstack(rows) if rows else np.empty((0,13))
    assert raw==ties+hidden+len(obs)
    r=summary(obs)
    r.update(visible=r.pop('body_back'),level=l,body_hits=hits,body_raw=raw,coincident=ties,layer_before=hidden,
         jumps_above_1m=int((obs[:,12]>1.).sum()),common_grade=np.round(np.percentile(obs[:,2],[0,5,25,50,75,95,100]),6).tolist()if len(obs)else [])
    names=Counter(obs[:,6].astype(int).tolist())
    r['leading_faces']=names.most_common(15)
    return obs,r
def audit(d,out,pattern,levels):
    a=j(d/'index.json')
    for k in sorted(a):
        if not re.search(pattern,k):continue
        for l in map(int,levels):
            p=out/k/(str(l)+'.json')
            if not p.exists():
                o,x=rows(d,k,l)
                x['files']=a[k]['final'];savej(p,x)
                if len(o):np.savez_compressed(p.with_suffix('.npz'),hits=o)
            else:x=j(p);assert x['files']==a[k]['final']
            print(k,l,x['visible'],x['above_1mm'],x['through_above_1mm'],x['jumps_above_1m'],x['layer_before'],x['common_grade'],flush=True)
if __name__=='__main__':audit(P(sys.argv[1]),P(sys.argv[2]),*sys.argv[3:])
