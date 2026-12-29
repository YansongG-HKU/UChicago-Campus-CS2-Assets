from geo import *
from surface import Asset
from planeaudit import test
from building_parts import soup,box
from support_scan import clusters
from edge_class import impacts,edge_score,classify
from window_match import support
from components import topology
K=key('BoothHarperCenter')
def bins(a):
    posts,rails,plates,pulls={},{},{},{}
    for i,s in a.groups.items():
        if len(s) not in (12,20):continue
        t=a.tri[s];lo,hi=bounds(t);h=hi-lo
        if len(s)==20:
            if lo[0]<-45.1 and abs(lo[2]-2.45)<.001:pulls[i]=s
            continue
        if h[2]>1. and h[2]<6. and max(h[:2])<.24 and abs(lo[2]-1.53)>.1:
            posts[i]=s
        if h[2]<.10 and min(h[:2])<.2 and max(h[:2])>2. and lo[2]>10.:
            rails[i]=s
        if abs(hi[2]-10.2025)<.0002 and abs(lo[2]-9.95)<.0002:plates[i]=s
    return posts,rails,plates,pulls
def surfaces(a,posts,rails,plates):
    t=a.tri;n=normal(t)
    # Use wall faces, before trim and window ornament. Require a parallel
    # full-height surface to sit directly behind every retained section.
    exclude=np.concatenate(list(posts.values())+list(plates.values())+list(rails.values()))
    wall=(abs(n[:,2])<.001)&(np.ptp(t[:,:,2],axis=1)>.8)&(np.max(np.ptp(t[:,:,:2],axis=1),axis=1)>1.2)
    wall[exclude]=False
    b=soup(t[wall]);mapping=np.where(wall)[0];d=np.vstack([np.eye(3)[:2],-np.eye(3)[:2]])
    pri={};tags={**posts,**rails}
    mid=np.array([t[s].mean((0,1)) for s in tags.values()])
    ids,h,v=b.cast((mid[:,None]+.24*d).reshape(-1,3),np.tile(-d,(len(mid),1)))
    dist=(h-.24).reshape(-1,4);match=(b.n[ids]*np.tile(d,(len(mid),1))).sum(1).reshape(-1,4)>.997
    for j,(i,s)in enumerate(tags.items()):
        mask=((dist[j]>=-.001)&(dist[j]<=.045))&match[j]
        if i in rails:
            ax=int(np.ptp(t[s,:,:2],axis=(0,1)).argmin());mask[1-ax::2]=False
        zn=np.where(mask)[0];pri[i]=[(d[u],float(dist[j,u]),mapping[ids[4*j+u]]) for u in zn]
    return pri
def bracket_uv(t):
    n=normal(t)
    u=np.eye(3)[np.argmin(abs(n),axis=1)]
    r=np.cross(n,u);r/=np.linalg.norm(r,axis=1,keepdims=True)
    uv=t@np.stack([r,np.cross(n,r)],axis=2)
    uv-=uv.min(1,keepdims=True);uv/=uv.max(1,keepdims=True)
    return uv*[.212,.435]+[.52,.535]
def reference(d):
    a=asset(d,K,0);p,r,z,y=bins(a)
    scores=surfaces(a,p,r,z)
    assert [len(v)for v in (p,r,z,y)]==[1220,112,9,6]
    return a,p,r,z,y,scores
def paired(ref,p,scores,target,posts):
    # Select actual near members nearest each prior middle station.
    # All corner/end details are mandatory because covers change direction.
    index=list(p)
    centre=np.array([ref.tri[s].mean((0,1)) for s in p.values()])
    keep=set(i for i in p if len(scores[i])!=1)
    for s in posts.values():
        pos=target.tri[s].mean((0,1))
        err=np.linalg.norm(centre-pos,axis=1);j=int(err.argmin())
        assert err[j]<1.2 and abs(pos[2]-centre[j,2])<.02,(err[j],pos,centre[j])
        keep.add(index[j])
    return keep
def trim(d,l,out):
    ref,p,r,z,y,scores=reference(d)
    unit=ref if not l else asset(d,K,l)
    posts,rails,plates,pulls=bins(unit)
    assert [len(u)for u in (posts,rails,plates,pulls)]==([626,0,9,0]if l else [1220,112,9,6])
    drop=[];more=[];report={}
    # Four diamond-shaped posts extend into the rear sight line along
    # 2 mm of the very edge of the paired pane. Trim only the concealed tip.
    trimleaf={}
    w=readmesh(d,K,0,'_Win');group(w)
    for i,pane_id,ax,side in [(3398,394,1,-1),(2876,982,1,-1),(1033,608,0,1),(2565,44,1,-1)]:
        s=p[i];t=ref.tri[s].copy()
        peak=np.max(t[:,:,ax]*side)
        edge=np.min(w.tri[w.groups[pane_id],:,ax]*side)
        assert .00196<peak-edge<.00205,(i,peak-edge)
        sel=abs(t[:,:,ax]*side-peak)<.00001
        t[sel,ax]=side*(edge-.00012)
        trimleaf[i]=(t,ref.q[s],flat(t))
        if not l:
            drop.append(s)
            more.append(trimleaf[i])
    report['post_tips']=list(trimleaf)
    # Keep the existing transom front. Move only its concealed rear edge
    # back to the outside of the glass. The posts extend beyond this section.
    changed=[]
    for i,s in r.items():
        t=ref.tri[s].copy()
        direction,offset,face=scores[i][0]
        plane=(ref.tri[face]@direction).mean()
        back=(t@direction)<plane
        assert back.sum()==18 and np.max(abs((t@direction)[back]-plane+.080))<.00003
        t[back]+=(plane+.0145-(t@direction)[back,None])*direction
        assert np.min(np.sum(normal(t)*normal(ref.tri[s]),axis=1))>.999999
        if not l:drop.append(s)
        more.append((t,ref.q[s],ref.n[s]))
        changed.append(int(i))
    report['transoms']=changed
    if l:
        # Retain closed cross-sections at every selected station.
        drop.extend(posts.values())
        cnt=Counter()
        selected=paired(ref,p,scores,unit,posts)
        for i,s in p.items():
            if i not in selected:continue
            cnt[len(s)]+=1
            if i in trimleaf:
                assert len(s)==12
                more.append(trimleaf[i])
            else:more.append((ref.tri[s],ref.q[s],ref.n[s]))
        report['posts']=dict(cnt)
    for i,s in plates.items():
        t=unit.tri[s].copy();t[t[:,:,2]>10.2,2]=10.2
        drop.append(s)
        more.append((t,unit.q[s],unit.n[s]))
    report['plate_tops']=len(plates)
    if not l:
        # Existing handles and the plane of the recessed door leaf determine
        # the span of two plain returns. No lock or fictitious hardware.
        checks=[]
        for i,s in y.items():
            lo,hi=bounds(unit.tri[s]);x,v,_=(lo+hi)*.5
            for h in [lo[2]+.033,hi[2]-.033]:
                wall=readmesh(d,K,l)
                j,g,b=wall.cast(np.array([[hi[0]+.001,v,h]]),np.array([[1.,0,0]]))
                end=float(hi[0]+.001+g[0]);assert abs(end+44.93)<.00002
                t=box([x,v-.009,h-.009],[-44.9295,v+.009,h+.009])
                more.append((t,bracket_uv(t),flat(t)))
                checks.append([int(i),round(v,6),round(h,6),round(end,6)])
        report['handle_seats']=checks
    # The top row of office panes reaches the exposed 22.5 m roof.
    # Continue the horizontal cap 18 mm from its actual corners (5 mm
    # beyond the 13 mm glass offset). Other wall vertices remain exact.
    ts=unit.tri
    cap=(ts.min(1)[:,2]>22.45)&(ts.max(1)[:,2]<22.51)&(np.ptp(ts[:,:,0],axis=1)>4.)&(normal(ts)[:,2]>.99)
    assert cap.sum()==2
    ct=ts[cap].copy();lo,hi=bounds(ct)
    assert np.max(abs(np.r_[lo[:2],hi[:2]]-[24.4592,-42.1792,37.72,-21.2608]))<.00003
    old=ct.copy()
    ct[:,:,:2]+=.018*np.sign(ct[:,:,:2]-(lo+hi)[:2]*.5)
    unitUV=unit.q[cap]
    # Extend only the return. Reuse the roof swatch, with the same
    # winding as the two upper faces and a shared edge on every side.
    a0=old[0,0];b0=old[0,1];c0=old[0,2]
    i0=ct[0,0];j0=ct[0,1];k0=ct[0,2]
    d0=old[1,1];l0=ct[1,1]
    rim=[]
    for u,v,w0,x in [(a0,d0,i0,l0),(d0,b0,l0,j0),(b0,c0,j0,k0),(c0,a0,k0,i0)]:rim.extend([[w0,x,v],[v,u,w0]])
    top=np.array(rim)
    assert normal(top)[:,2].min()>.9999
    transform=np.linalg.solve(old[0,1:,:2]-old[0,0,:2],unitUV[0,1:]-unitUV[0,0])
    tex=lambda pts:(pts[:,:,:2]-old[0,0,:2])@transform+unitUV[0,0]
    assert abs(tex(old)-unitUV).max()<.000001
    more.append((top,tex(top),flat(top)))
    report['office_return_m']=.018
    q,h,n=map(np.vstack,zip(*more))
    labels=np.concatenate([np.full(len(u),j)for j,(u,b,c)in enumerate(more)])
    discard=np.concatenate(drop)
    assert len(np.unique(discard))==len(discard)
    info=unit.write(out/'edits',discard,q,h,n,labels,eps=1.e-9)
    print(l,info['after'],info['after_topology'],report.get('posts'),flush=True)
    savej(out/'records'/('frame'+str(l)+'.json'),dict(edit=info,measure=report))
def pane(d,l,out):
    units=[Asset(d/'staged',d/'cache',K,'BoothHarperCenter',q,'_Win')for q in [0,l]]
    a,b=units
    info=b.write(out/'edits',np.arange(len(b.t)),a.tri,a.q,a.n,eps=1.e-9)
    savej(out/'records'/('windows'+str(l)+'.json'),info)
def run(d,out):
    for l in (0,1):trim(d,l,out)
    for l in (1,2):pane(d,l,out)
