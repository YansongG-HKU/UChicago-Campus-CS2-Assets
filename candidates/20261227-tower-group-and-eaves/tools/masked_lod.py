"""Same frustum before/after shell and triage of alpha-cut geometry, in local coordinates. No game lighting or material simulation."""
import numpy as np
from ortho import axes,project
from anchor_faces import fbx
from review import j,save
from palette import sample
from PIL import Image
from pathlib import Path
import sys
def visible(m,P,u,albedo):
    q0=np.zeros(len(P))+np.inf;directions=np.broadcast_to(u,P.shape)
    remaining=np.arange(len(P));a=P.copy()
    for _ in range(24):
        if not len(remaining):break
        v=directions[remaining]
        ids,d,w=m.cast(a,v)
        hit=ids>=0
        live=np.where(hit)[0]
        opaque=hit.copy()
        if albedo is not None:
            uv=m.sample(ids[live],w[live])
            opaque[live]=sample(albedo,uv,'BaseColor')[:,3]>127.5
        q0[remaining[opaque]]=np.einsum('ij,ij->i',a[opaque]-P[remaining[opaque]],v[opaque])+d[opaque]
        more=hit&~opaque
        a=a[more]+v[more]*(d[more]+.00015)[:,None]
        remaining=remaining[more]
    if len(remaining):raise ValueError('more than 24 transparent layers')
    return q0
def group(src,k,l):
    f,m=fbx(src,k,l)
    cfg=j(f.parent/'settings.json').get('sharedAssets',{})
    name=f.stem+'_BaseColor.png'
    file=f.parent/cfg.get(name,name)
    texture=None
    if file.is_file():
        a=np.asarray(Image.open(file))
        if a.shape[-1]==4 and np.any(a[:,:,3]<128):texture=a
    return m,texture
def study(old,new,k,size=300):
    # Compare both distant surfaces to the same final middle. Keep the old middle for the original transition.
    items=[group(path,k,l)for path,l in [(old,1),(old,2),(new,1),(new,2)]]
    rows=[];render=[(m.p,m.t)for m,_ in items]
    for el in [8,26,54]:
        for az in range(0,360,45):
            screen,step,o=project(render,az,el,size)
            M=axes(az,el);y,x=np.mgrid[:size,:size]
            start=max(q[:,2].max() for q in screen)+5
            p=np.c_[o[0]+(x.ravel()+.5)*step,o[1]+(y.ravel()+.5)*step,np.full(x.size,start)]@M.T
            v=[visible(m,p,-M[:,2],a)for m,a in items]
            def diff(a,b):
                both=np.isfinite(a)&np.isfinite(b)
                union=np.isfinite(a)|np.isfinite(b)
                dz=abs(a[both]-b[both])
                return [both.sum()/union.sum(),(dz>1).sum()*step**2,np.percentile(dz,95),np.mean(np.minimum(dz,2.))]
            rows.append(dict(az=az,el=el,baseline=diff(v[0],v[1]),old_far_vs_final_mid=diff(v[2],v[1]),candidate=diff(v[2],v[3])))
    q=dict(scope='Body only, two-sided rays, bilinear base-level alpha threshold 0.5. Local model metres, no editor result.',
           fields=['silhouette_iou','depth_error_over_1m_m2','depth_error_p95_m','depth_error_mean_clipped_to_2m_m'],
           size=size,mean={},worst={})
    for f in ['baseline','old_far_vs_final_mid','candidate']:
        a=np.array([r[f] for r in rows])
        q['mean'][f]=a.mean(0).round(6).tolist();q['worst'][f]=np.r_[a[:,0].min(),a[:,1:].max(0)].round(6).tolist()
        for row in rows:row[f]=np.round(row[f],6).tolist()
    q['views']=rows
    return q
if __name__=='__main__':
    old,new,out=map(Path,sys.argv[1:4])
    for name in sys.argv[4:]:
        q=study(old,new,name)
        print(name,q['mean'],flush=True);save(out/(name+'.json'),q)
