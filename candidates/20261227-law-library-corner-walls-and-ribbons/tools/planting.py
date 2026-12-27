"""Low planting strips from measured pairs of box components. No off-model addition.
Keep existing site/bridge cuts and every current map outside vacant chart tiles.
"""
from pathlib import Path
import numpy as np,sys
from surface import Asset,normal
from palette import encode,sample
from texture_finish import encode_png
from guard8 import layout,unsafe
from review import j,save
from PIL import Image
from rays import Mesh
from uv_study import ROLES
from loft import panel,footprint_ring
from stpaul_shell import link
from collections import Counter
penn=['Penn/'+s for s in 'HillCollegeHouse AnnenbergCenter CollegeHall HoustonHall PennMuseum SteinbergDietrich FisherFineArts IrvineAuditorium'.split()]
def asset(root,k,l):
    return Asset(root/'staged',root/'cache',k,j(root/'index.json')[k]['base'],l)
def beds(a):
    items={}
    for i,g in sorted(a.groups.items()):
        t=a.tri[g];mn=t.min((0,1));mx=t.max((0,1));c=np.round((mn+mx)/2,3);d=mx-mn
        if len(g)==12 and min(abs(mx[2]-.06),abs(mx[2]-.08))<.0001 and np.prod(d[:2])>4:
            items.setdefault(tuple(c[:2]),[]).append(i)
    for u,v in items.values():
        pieces=[]
        for i,h in [(u,.06),(v,.08)]:
            ids=a.group(i);t=a.tri[ids];lo=t.min((0,1));hi=t.max((0,1))
            assert abs(h-hi[2])<.0001 and np.max(abs(t[:,:,:2]-(lo[:2]+(hi-lo)[:2]*(t[:,:,:2]>(lo+hi)[:2]/2))))<.0001
            top=ids[normal(t)[:,2]>.99];assert len(top)==2
            X=a.tri[top,:,:2].reshape(-1,2)
            U=a.q[top].reshape(-1,2)
            J=np.c_[X,np.ones(len(X))]
            T=np.linalg.lstsq(J,U,rcond=None)[0]
            assert abs(J@T-U).max()<.000002
            pieces.append((lo[:2],hi[:2],T))
        assert min(pieces[1][0]-pieces[0][0])>.1
        yield int(u),int(v),*pieces
def box_ring(a,b,h):
    return footprint_ring(np.array([a,[b[0],a[1]],b,[a[0],b[1]]]),h)
def hill_cut(b):
    cut=[];log=[]
    # The three jamb backs ended on the same plane as the back of
    # the lintel. Keep front and section plane normals unchanged.
    g=b.group(184,196,208);ids=np.unique(b.t[g]);sel=ids[abs(b.p[ids,1]+18.325)<.00005]
    assert len(sel)==12 and not np.isin(b.t[np.setdiff1d(np.arange(len(b.t)),g)],sel).any()
    b.p[sel,1]-=.003
    b.raw[sel]=b.p[sel]@b.inv;b.tri=b.p[b.t]
    for i,axis,occluder in [(184,2,220),(196,2,220),(208,2,220),(172,1,244)]:
        ids=b.group(i);faces=ids[normal(b.tri[ids])[:,axis]>.999]
        assert len(faces)==2
        points=b.tri[faces].reshape(-1,3)
        mask=b.group(occluder)
        solid=Mesh(b.p,b.t[mask])
        margins=[]
        # All selected end caps have a full rectangular overlap. Check
        # dense interior as well as corners on six axes from the cap.
        w=np.array([[u,v,50-u-v]for u in range(51) for v in range(51-u)])/50.
        q=np.vstack([w@t for t in b.tri[faces]])
        for d in np.vstack([np.eye(3),-np.eye(3)]):
            r=np.broadcast_to(d,q.shape)
            idx,dist,_=solid.cast(q,r)
            assert np.all(idx>=0) and np.all((solid.n[idx]@d)>.99) and min(dist)>.001
            margins.append(round(float(dist.min()),6))
        log.append(dict(block=i,hidden_by=occluder,rectangle_min_m=points.min(0).round(5).tolist(),
             rectangle_max_m=points.max(0).round(5).tolist(),samples_per_axis=len(q),clearance_m=margins))
        cut.extend(faces)
    assert len(cut)==8
    return cut,log
def bridge_posts(a,b):
    # Two end caps butt against the two existing full-height moat walls.
    # Confirm footprint, orientation and overlap in the actual donor.
    import shapely as sh
    cut=[];tests=[];xyz=[];uv=[]
    for at in (-22.2,-18.6):
        p=[]
        for key in (0,76):
            ids=b.group(key);z=b.tri[ids]
            selected=ids[abs(z[:,:,1]-at).max(1)<.00005];assert len(selected)==2
            directions=normal(b.tri[selected])[:,1].round()
            assert ((directions*(1 if at==-22.2 else -1)*(1 if key==0 else -1))==1).all()
            p.append(sh.union_all(sh.polygons(b.tri[selected][:,:,[0,2]].round(5))))
        covered=p[0].intersection(p[1]).area
        assert p[1].difference(p[0]).area<1.e-9 and abs(covered-1.007)<1.e-5
        tests.append(dict(y=at,total_m2=p[1].area,covered_m2=covered));cut.extend(selected)
    # Reuse the same four sides under the same rail and translate them
    # along Y to four measured mid-tier stations on each side.
    for sign in (-1,1):
        rail=88 if sign<0 else 130
        post_ids=[100,110,120] if sign<0 else [142,152,162]
        tracks=[]
        for g in a.groups.values():
            t=a.tri[g];lo=t.min((0,1));hi=t.max((0,1));c=(lo+hi)*.5
            if len(t)==12 and abs(c[0]-sign*2.57)<.00001 and hi[2]<1.0 and hi[2]>.95 and lo[2]<.001:
                tracks.append(c[1])
        assert len(tracks)==4
        ids=b.group(post_ids[1])
        mask=ids[abs(normal(b.tri[ids])[:,2])<.01]
        assert len(mask)==8
        cut.extend(b.group(*post_ids))
        cap=b.tri[b.group(rail)]
        path=Mesh(b.p,b.t[b.group(0,76)])
        for y in sorted(tracks):
            P=b.tri[mask].copy()
            P[:,:,1]+=y-(P[:,:,1].min()+P[:,:,1].max())*.5
            t=P[P[:,:,2]>.98];q=P[P[:,:,2]<.001]
            assert ((t>cap.min((0,1))+.001)&(t<cap.max((0,1))-.001)).all()
            d=np.broadcast_to([0.,0.,1.],q.shape)
            for vec in (d,-d):
                i,h,_=path.cast(q,vec)
                assert min(i)>=0 and ((path.n[i]*vec).sum(1)>.99).all() and min(h)>.009
            xyz.extend(P);uv.extend(b.q[mask])
    assert len(cut)==len(xyz)==64
    return cut,np.asarray(xyz),np.asarray(uv),tests
def analyze(a,b):
    k=a.k
    if k==penn[0]:
        cut,r=hill_cut(b)
        return cut,dict(embedded=r),'flush'
    if k==penn[1]:return [],{},'bevel'
    if k in (penn[2],penn[3]):return [],{},'closed'
    raise ValueError(k)
def add_strip(x,y,method,out):
    outer=box_ring(*x[:2],-.011)
    ledge=box_ring(*x[:2],.06 if method!='flush'else .08)
    face=box_ring(*y[:2],.08)if method!='flush'else ledge
    def add(t,role):
        assert len(t)%2==0
        for v in t.reshape(-1,2,3,3):out.append([v,role,x,y])
    add(panel(face),'flush' if method=='flush'else 'green')
    if method!='flush':add(link(ledge,face),'rim')
    add(link(outer,ledge),'edge')
    if method=='closed':add(panel(outer)[:,::-1],'bottom')
def tile(rec,slot,S):
    xyz,role,x,y=rec
    X,Y,size=slot;pad=int(min(size//3,max(6,round(.12*size))));d=size-2*pad
    P=xyz.reshape(-1,3);a=P.min(0);b=P.max(0)
    if role=='edge':
        z=np.c_[P[:,int(np.ptp(P[:,:2],0).argmax())],P[:,2]]
        t=z.min(0);e=np.ptp(z,axis=0)
        uv=((z-t)/e)
    else:
        uv=(P[:,[1,0]]-a[[1,0]])/(b-a)[[1,0]];uv[:,1]=1-uv[:,1]
    q=((uv*d+[X+pad,Y+pad])/S).reshape(-1,3,2)
    assert not unsafe(q).any()
    # Preserve the two measured source rectangles. Use the rim's top
    # material on the thin, vertical side, avoiding a stretcher seam.
    h,w=np.mgrid[:size,:size]
    t=np.clip((np.c_[w.ravel()+.5,size-h.ravel()-.5]-pad)/d,0.,1.)
    if role=='edge':
        long=int(np.ptp(P[:,:2],0).argmax())
        xy=np.tile(a[:2],(len(t),1));xy[:,long]+=t[:,0]*(b[long]-a[long])
    else:xy=a[:2]+np.c_[1.-t[:,1],t[:,0]]*(b-a)[:2]
    inside=np.all((xy>=y[0])&(xy<=y[1]),axis=1)
    if role!='flush':inside[:]=role=='green'
    I=np.c_[xy,np.ones(len(xy))]
    result=I@x[2];result[inside]=I[inside]@y[2]
    return q,result,(X,S-Y-size,size)
def build(root,out,k):
    a=asset(root,k,1);b=asset(root,k,2)
    plan=list(beds(a));assert plan
    cut,stats,kind=analyze(a,b)
    rec=[];log=[]
    for u,v,x,y in plan:
        add_strip(x,y,kind,rec)
        log.append(dict(ids=[u,v],edge=np.array(x[:2]).round(5).tolist(),green=np.array(y[:2]).round(5).tolist()))
    xyz=np.vstack([f for f,*_ in rec])
    assert len(b.t)+len(xyz)-len(cut)<=500
    path=out/'edits'/k
    S=Image.open(b.f.parent/(b.stem+'_BaseColor.png')).size[0]
    target=np.zeros((len(rec),3,2))
    target[:,1,0]=np.array([45 if r in ('green','flush')else 3 for _,r,*_ in rec])/S
    slots=layout(b.q,target,S,8,True)
    req=[tile(t,s,S)for t,s in zip(rec,slots)]
    q=np.vstack([x[0]for x in req])
    if k==penn[0]:
        dropped,P,Q,tests=bridge_posts(a,b)
        xyz=np.vstack([xyz,P]);q=np.vstack([q,Q]);cut.extend(dropped)
        stats.update(upper_bridge=tests)
    report=b.write(out/'edits',cut,xyz,q)
    notes={}
    for role in ROLES:
        old=b.f.parent/(b.stem+'_'+role+'.png')
        src=np.asarray(Image.open(a.f.parent/(a.base+'_'+role+'.png')))
        img=np.array(Image.open(old));assert img.shape[:2]==(S,S)
        for (_,r,*_),(_,where,(x,y,d))in zip(rec,req):
            v=encode(sample(src,where,role))
            if role=='Normal' and r not in ('green','flush'):v[:,:3]=[128,128,255]
            if role=='BaseColor' and v.shape[1]>3:v[:,3]=255
            img[y:y+d,x:x+d,:]=v.reshape(d,d,-1)
        before=old.read_bytes()
        if np.array_equal(np.asarray(Image.open(old)),img):
            notes[role]=0;continue
        result=encode_png(before,img)
        assert not (path/old.name).exists()
        (path/old.name).write_bytes(result)
        notes[role]=len(result)-len(before)
    save(out/'records'/(k+'.json'),dict(**stats,method=kind,new=report,components=log,atlas=slots.tolist(),
               delta_png_bytes=notes,removed=sorted(map(int,cut))))
    print(k,kind,report['after'],len(plan),notes,flush=True)
if __name__=='__main__':
    for k in sys.argv[3:]or penn[:4]:build(Path(sys.argv[1]),Path(sys.argv[2]),k)
