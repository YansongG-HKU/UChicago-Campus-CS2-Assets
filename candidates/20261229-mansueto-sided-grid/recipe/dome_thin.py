"""Use the actual intersections of the main frame and its two measured transverse dimensions.
Carry a continuous explicitly sided profile through the existing LOD1 stations.
"""
from geo import *
from roof_atlas import texture,ROLES
from PIL import Image
from surface import topology,tangent_basis,tangent_data,replace
from precision import overlap
from guard8 import unsafe
from scipy.spatial import cKDTree
K=key('MansuetoLibrary')
def stations(d):
    a,b=[asset(d,K,l)for l in [0,1]]
    # Only long, 120 mm open strips in the glass grid, never the lower beams,
    # connector, summit or edge capping.
    reference=[]
    for j,c in a.groups.items():
        if len(c)<30:continue
        t=a.tri[c];lo,hi=bounds(t);ax=np.argmin((hi-lo)[:2])
        if abs((hi-lo)[ax]-.075)>.00002:continue
        reference.append((j,ax,t,lo,hi))
    for i,ix in b.groups.items():
        t=b.tri[ix];lo,hi=bounds(t)
        ax=int(np.argmin((hi-lo)[:2]));u=1-ax
        if i<=577 or abs((hi-lo)[ax]-.12)>.00003 or b.n[ix,:,2].min()<.03:continue
        records=[(j,q)for j,c,q,l,r in reference if c==ax and
            np.max(np.abs(np.r_[lo-l,hi-r]))<=.05001]
        assert len(records)==1,(i,records[:1])
        j,q=records[0]
        v=np.unique(t.reshape(-1,3)[:,[u,2]].round(9),axis=0)
        assert len(v)==len(t)//2+1 and (np.diff(v[:,0])>.002).all(),(i,len(v),len(t))
        centers=np.full((len(v),3),(lo[ax]+hi[ax])*.5)
        centers[:,[u,2]]=v
        # The near rail has individually capped mitres. Join their paired upper and
        # lower points at mid-angle. The two transverse tips are already shared.
        pts=np.unique(q.reshape(-1,3),axis=0)
        ds=cKDTree(pts).query_ball_point(centers,.03753)
        groups=[]
        for c,p in zip(centers,ds):
            dif=pts[p]-c
            assert abs(np.linalg.norm(dif,axis=1)-.0375).max()<.00003,(i,c,p)
            side=dif[:,ax]
            top=dif[:,2]
            masks=(side<-.03,top>.008,side>.03,top<-.008)
            assert all(v.any()for v in masks)and sum(v.sum()for v in masks)==len(dif),(i,dif)
            groups.append([c+dif[sel].mean(0)for sel in masks])
        rings=np.array(groups)
        yield i,j,ax,ix,centers,rings
def sweep_(rings):
    faces=[]
    c=rings.mean(1)
    # Order rings so their outward normal points along the rail.
    p,q,r=rings[0,:3]
    if np.cross(q-p,r-p)@(c[1]-c[0])<0:rings=rings[:,::-1]
    for a,b in zip(rings,rings[1:]):
        for i in range(4):
            j=(i+1)%4
            faces.extend([[a[i],a[j],b[i]],[a[j],b[j],b[i]]])
    for i,r in [(0,rings[0,::-1]),(1,rings[-1])]:
        faces.extend([[r[0],r[1],r[2]],[r[0],r[2],r[3]]])
    t=np.array(faces)
    prop=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3))
    assert not any(prop.values()),prop
    volume=np.sum(t[:,0]*np.cross(t[:,1],t[:,2]))/6.
    assert volume>0
    return t,volume
def remap(a,remove,extra):
    mask=(a.q[:,:,0]>.8).all(1)&(a.q[:,:,1]>.035).all(1)&(a.q[:,:,1]<.20).all(1)
    assert mask[remove].all()
    keep=mask.copy();keep[remove]=False
    original=a.q[mask]
    left,bottom=original.min((0,1))
    right,top=original.max((0,1))
    assert np.max(abs(np.array([left,bottom,right,top])-[.824,.044,.976,.196]))<.000002
    tints={}
    for r in ROLES:
        with Image.open(texture(a,r))as im:
            assert im.size==(4096,4096)
            sample=im.crop((3374,3292,3998,3916))
            assert all(v==w for v,w in sample.getextrema()),(r,sample.getextrema())
            tints[r]=[v for v,_ in sample.getextrema()]
    # Exact 4-pixel steps. After half storage, corners remain separated at the
    # high-U end. No writes to the material textures or any other swatch.
    amount=int(sum(keep))+extra
    v=np.arange(amount)
    base=np.c_[v%140,v//140]*4+[3406,208]
    uv=(base[:,None]+np.array([[0,0],[2,0],[0,3]]))/4096.
    assert (uv.min((0,1))>[left,bottom]).all()and(uv.max((0,1))<[right,top]).all()
    q=uv[:sum(keep)].copy()
    flips=np.linalg.det(a.q[keep,1:]-a.q[keep,:1])<0
    q[flips]=q[flips,::-1]
    assert not unsafe(uv).any()
    for typ in ('f4','f2'):
        coord=uv.astype(typ).astype('f8')
        assert not overlap(coord)['pairs_gt_1e_minus_9']
        old=a.q[~mask].astype(typ).astype('f8')
        assert not ((old[:,:,0].max(1)>.822)&(old[:,:,1].min(1)<.2)).any()
    a.q[keep]=q
    for name,arr in tangent_data(a.g):
        tang=tangent_basis(a.tri[keep],q,a.n[keep])[0 if name.startswith('LayerElementTangent/') else 1]
        arr[keep]=tang@a.inv
        replace(a.g,name,arr)
    return uv[sum(keep):],dict(before=int(sum(mask)),rebound=int(sum(keep)),after=amount,colors=tints)
def build(d,out):
    a=asset(d,K,1)
    extra=[];drop=[];sections=[];history=[]
    for i,j,ax,ii,c,rings in stations(d):
        # At most one original interval is skipped, and only where the measured
        # cross-rail still intersects and envelope error stays below the radius.
        take=np.ones(len(c),bool);res=[]
        span=np.linalg.norm(c[1:]-c[:-1],axis=1)
        for idx in range(1,len(c)-1):
            if not take[idx-1] or span[idx-1]<.3 or span[idx]<.3:continue
            s=c[idx+1]-c[idx-1]
            fraction=(c[idx]-c[idx-1])@s/(s@s)
            ref=rings[idx-1]*(1.-fraction)+rings[idx+1]*fraction
            loss=float(np.linalg.norm(rings[idx]-ref,axis=1).max())
            if loss<.026:
                res.append(loss)
                take[idx]=False
        rings=rings[take];c=c[take]
        v,volume=sweep_(rings)
        sections.extend([i]*len(v))
        drop.extend(ii);extra.extend(v)
        history.append(dict(mid=int(i),near=int(j),axis=ax,rings=len(c),new=len(v),old=len(ii),thinned=len(res),max_deviation_mm=round(max(res,default=0.)*1.e3,6),
            signed_volume_m3=round(float(volume),8),max_tip_misalignment_mm=round(float(abs(c-rings.mean(1)).max()*1000.),6)))
    assert len(history)==59 and len(drop)==2568
    extra=np.array(extra);uv,swatch=remap(a,drop,len(extra))
    record=a.write(out/'edits',drop,extra,uv,flat(extra),sections=sections,eps=1.e-8)
    savej(out/'records'/K/'rails.json',dict(rails=history,tint=swatch,export=record))
    print(K,len(history),len(extra),swatch,record,flush=True)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
