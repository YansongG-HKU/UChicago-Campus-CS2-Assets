"""Lillie House. Use the source grid for trim seats and the nine actual porch treads.
Never move the supplied independent glazing, the foundation datum, or a door plane.
"""
from lillie_shell import K,sh
from pathlib import Path
from surface import Asset,normal,flat
from rays import Mesh
from review import j,save
from collections import Counter
from plate_rays import inspect
import numpy as np,sys
def trim(a):
    m=Mesh(a.p,a.t);p=m.tri
    # End faces of the four ground slabs and the short cross-gable returns.
    # Remove a face only where another same-normal sheet covers the full face.
    A=p[:,:,2];z=A.min(1);Z=A.max(1)
    test=((abs(z)<.00003)&(abs(Z-.115)<.00003))|((abs(z-10.81)<.00003)&(abs(Z-11.96)<.00003)&(abs(m.n[:,1])>.9999))
    cut=np.zeros(len(m.t),bool)
    for i in np.flatnonzero(test):
        ax=int(abs(m.n[i]).argmax())
        ids=np.flatnonzero((~test)&((m.n@m.n[i])>.999999)&(abs(p[:,:,ax]-p[i,0,ax]).max(1)<.00002))
        if not len(ids):continue
        poly=sh.polygons(np.delete(p[i],ax,axis=1))
        b=sh.union_all(sh.polygons(np.delete(p[ids],ax,axis=2)))
        if sh.covered_by(poly,b.buffer(.000007)):cut[i]=True
    # At the join with the south porch, the two sheets behind the porch
    # and the exterior wall together span the remaining 0.115 m strip.
    joins=test&(abs(p[:,:,1]+6.625).max(1)<.00005)&(abs(z)<.00003)&(~cut)
    assert joins.sum()==6
    front=p[joins][:,:,0];assert front.min()>=-4.00001 and front.max()<=10.00001
    cut|=joins
    return cut
def partial(t):
    # Front .19 m of the curved spandrel is already present in the leaf reveal.
    # Shorten only its parallel duplicate, confirmed by all three projected corners.
    m=Mesh(t.reshape(-1,3),np.arange(len(t)*3).reshape(-1,3))
    depth=np.ptp(t[:,:,1],axis=1)
    src=np.flatnonzero((abs(depth-.19)<.00003)&(abs(m.n[:,1])<.0001))
    long=np.flatnonzero((abs(depth-.7)<.00003)&(abs(m.n[:,1])<.0001))
    count=0
    for i in long:
        if abs(m.n[i,0])<.05 or abs(m.n[i,2])<.05:continue
        ids=src[((m.n[src]@m.n[i])>.999999)&(abs(t[src,:,1].max(1)-t[i,:,1].max())<.00003)]
        t0=np.delete(t[i],1,axis=1)
        ids=ids[np.max(np.abs((t[ids]-t[i,0])@m.n[i]),axis=1)<.00002]
        if len(ids)<2:continue
        u=np.delete(t[ids].reshape(-1,3),1,axis=1)
        assert abs(t0[:,None]-u).max(2).min(1).max()<.00002
        t[i,abs(t[i,:,1]-t[i,:,1].max())<.00002,1]=t[ids,:,1].min()
        count+=1
    return count
def course_breaks(a,win,level,t,cut,stats):
    """Keep the measured course sections and material, stop at the actual light widths."""
    donors={};bars=[]
    for i,g in sorted(a.groups.items()):
        if len(g) not in (12,22,32):continue
        q=a.tri[g];lo=q.min((0,1));hi=q.max((0,1));w=hi-lo
        if abs(w[2]-(.345 if level else .09775))>.00004 or abs(min(w[:2])-(.3 if level else .085))>.00003:continue
        tang=int(w[:2].argmax());ax=1-tang
        planes=(-10.,10.,1.,9.) if ax==0 else (-9.125,-6.625,8.375)
        middle=(lo[ax]+hi[ax])/2
        plane=min(planes,key=lambda s:abs(middle-s))
        sign=np.sign(middle-plane)
        assert abs(abs(middle-plane)-.12)<.00008
        if len(g)==12:donors.setdefault((ax,sign),g)
        bars.append((g,ax,tang,lo,hi,plane,sign))
    new=[];uv=[]
    assert len(bars)==(19 if level else 76)
    for g,ax,tang,lo,hi,plane,s in bars:
        sub=donors[(ax,s)]
        tx=a.tri[sub];p0=tx.min((0,1));p1=tx.max((0,1))
        # Only use a matching end profile. The brick atlas is shared with the
        # original two sections of the same line. Do not generate any new maps.
        Q=tx.copy()
        Q[:,:,[ax,2]]+=(lo-p0)[[ax,2]]
        if not level:
            rear=np.abs(Q[:,:,ax]-(plane+s*.0775))<.00002
            Q[:,:,ax][rear]=plane-s*.004
        if ax==0:
            Q[:,:,2]+=np.sign(Q[:,:,2]-(lo[2]+hi[2])/2)*.0017
        gaps=[]
        for k in range(0,len(win.t),2):
            w=win.tri[k:k+2]
            if abs(win.n[k,ax]-s)>.0001 or abs((w[0,0,ax]-plane)*s+.19)>.00002:continue
            if w[:,:,2].min()>hi[2]+.004 or w[:,:,2].max()<lo[2]-.004:continue
            gaps.append((w[:,:,tang].min()-.085,w[:,:,tang].max()+.085))
        if ax==1 and abs(plane-8.375)<.001 and lo[2]<8.18:
            gaps.append((-8.226,-5.774))
        if ax==1 and abs(plane+6.625)<.001 and lo[2]<8.28:
            gaps.append((.973,9.027))
        low=lo[tang]+.003;high=hi[tang]-.003
        cuts=sorted((max(l,low),min(r,high))for l,r in gaps if r>low and l<high)
        seg=[]
        cursor=low
        for l,r in cuts:
            if l-cursor>.015:seg.append((cursor,l))
            cursor=max(cursor,r)
        if high-cursor>.015:seg.append((cursor,high))
        if not cuts and len(g)==12:continue
        cut[g]=True
        stats['split_runs']+=1;stats['seated_spans']+=len(seg)
        for l,r in seg:
            q=Q.copy()
            q[:,:,tang]=np.where(abs(q[:,:,tang]-p0[tang])<.00003,l,r)
            src=normal(tx);dst=normal(q)
            assert (src*dst).sum(1).min()>.62
            new.append(q);uv.append(a.q[sub])
    return np.concatenate(new),np.concatenate(uv)
def build(root,out,level,donor):
    a=Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],level)
    stat=Counter();t=a.tri.copy()
    before=Mesh(a.p,a.t)
    cut=trim(a);stat['duplicate_slivers']=int(cut.sum())
    stat['arch_returns']=partial(t)
    for i,g in sorted(a.groups.items()):
        if len(g)<12:continue
        q=t[g].copy();lo=q.min((0,1));hi=q.max((0,1));w=hi-lo
        x,y,z=lo;X,Y,Z=hi;dx,dy,dz=w
        def near(u,v):return abs(u-v)<.00007
        def at(ax,s,r):
            mask=abs(q[:,:,ax]-s)<.00005;assert mask.any()
            q[:,:,ax][mask]=r
        # Course corners. Back of the individual brick is 25 mm off the wall.
        if len(g)==12 and near(dz,.12075) and near(max(dx,dy),.56) and near(min(dx,dy),.15):
            ax=int(np.argmin(w[:2]))
            planes=(-10.,10.,1.,9.) if ax==0 else (-9.125,-6.625,8.375)
            d,h,plane=min((abs(v-s),v,s)for v in (lo[ax],hi[ax])for s in planes)
            assert near(d,.025)
            at(ax,h,plane+.003*np.sign(plane-h))
            if ax==0:
                at(2,z,z-.0018);at(2,Z,Z+.0018)
            if near(x,3.92) and near(y,-6.8) and Z<7.424:
                # These courses are entirely inside the single-storey porch.
                assert x>1. and X<9. and z>.115 and Z<7.424
                cut[g]=True;stat['buried_courses']+=1
            else:stat['quoins']+=1
        elif len(g)==12 and near(dz,.09775) and near(min(dx,dy),.085):
            ax=int(np.argmin(w[:2]))
            planes=(-10.,10.,1.,9.) if ax==0 else (-9.125,-6.625,8.375)
            d,h,plane=min((abs(v-s),v,s)for v in (lo[ax],hi[ax])for s in planes)
            assert near(d,.0775),(i,lo,hi)
            at(ax,h,plane+.004*np.sign(plane-h))
            if ax==0:
                at(2,z,z-.0017);at(2,Z,Z+.0017)
                at(1,y,y+.0025);at(1,Y,Y-.0025)
            else:at(0,x,x+.0025);at(0,X,X-.0025)
            stat['courses']+=1
        elif level and len(g)==12 and near(dx,6.) and near(dy,.3) and near(Z,11.6725):
            at(0,x,x+.003);at(0,X,X-.003);stat['belt_ends']+=1
        elif len(g)==12 and near(x,-7.03) and near(dx,.06) and near(dy,.06) and near(z,1.8975):
            # A static -0.38 offset was left behind the revised -0.19 door.
            # Leave 6 mm of the central bronze bar inside its actual leaf.
            q[:,:,1]+=.214;stat['leaf_bars']+=1
        elif len(g)==144 and near(z,3.177625) and near(dy,.035):
            q[:,:,1]+=.101;stat['pulls']+=1
        elif len(g)==144 and near(dy,.09) and near(y,8.62):
            q[:,:,1]-=.019;stat['hood_trim']+=1
        elif len(g)==48 and near(dy,.05) and near(Y,-6.67):
            q[:,:,1]+=.048;stat['lozenges']+=1
        elif len(g)==12 and near(Z,15.134) and near(dx,8.25):
            at(0,x,x+.004);at(0,X,X-.004);stat['ridge']+=1
        elif len(g)==36 and near(Z,12.765) and near(dx,.38):
            at(2,Z,Z+.003);at(2,z,z-.003);stat['coping']+=1
        elif len(g)==12 and near(Z,8.28) and near(dx,.38):
            at(2,Z,Z+.003);at(2,z,z-.003);stat['returns']+=1
        elif len(g)==12 and near(dx,.16) and near(dy,.78) and near(Y,9.125):
            at(1,Y,Y+.006);stat['piers']+=1
        elif len(g)==12 and near(dx,.30) and near(dy,.28) and near(z,0.) and y>9.2:
            if round((y-9.235)/.25)%2==1:
                at(0,x,x-.0025);at(0,X,X+.0025);stat['cheeks']+=1
        elif len(g)==12 and near(dx,2.6) and near(dy,.8) and near(Z,1.8975):
            at(2,Z,Z-.004);stat['threshold']+=1
        elif len(g)==12 and near(dx,2.3) and near(dy,.55) and near(z,.08625):
            at(2,z,0.);stat['toe']+=1
        elif len(g)==12 and near(x,10.05) and near(dx,1.5) and near(dy,3.):
            at(0,x,9.997);stat['landings']+=1
        elif len(g)==12 and near(x,10.55) and near(dx,1.1) and near(dy,.22) and near(dz,.092):
            index=int(round((y+1.635)/.2))
            if index>0:
                # Only the lower rear edge reaches down to the previous tread.
                # Preserve all top heights and the open space under the flight.
                pick=(abs(q[:,:,2]-z)<.0001)&(abs(q[:,:,1]-y)<.0001)
                q[:,:,2][pick]=Z-3.565/15-.002
                if index%2:
                    at(0,x,x+.002);at(0,X,X-.002)
                stat['escape_treads']+=1
        elif len(g)==12 and near(dx,.06) and abs(dy-2.8431)<.002 and x>10.5:
            if x>11.:q[:,:,0]-=.068
            upper=q[:,:,1]>0
            q[:,:,1]+=np.where(upper,.10,-.10)
            q[:,:,2]+=np.where(upper,.23,0.)
            stat['escape_handrails']+=1
        elif len(g) in (36,216) and near(min(dx,dy),.18 if level else .16):
            ax=int(np.argmin(w[:2]))
            planes=(-10.,10.) if ax==0 else (-9.125,-6.625,8.375,9.125)
            d,h,plane=min((abs(v-s),v,s)for v in (lo[ax],hi[ax])for s in planes)
            assert near(d,.01 if level else .02)
            at(ax,h,plane+.003*np.sign(plane-h))
            stat['surrounds']+=1
        t[g]=q
    # Seat every jamb into the opaque backing behind the actual _Win
    # plane. CG opening panels intentionally have their own UV charts.
    from anchor_faces import fbx
    from scipy.spatial import cKDTree
    win=fbx(root,K,level,'_Win')[1]
    dist,ix=cKDTree(win.tri.reshape(-1,3)).query(a.p)
    corner=dist[a.t]<.00005
    face=ix[a.t]//3
    assert len(np.unique(face[corner]//2))==68 and corner.sum()==816
    assert np.abs((before.n[:,None]*win.n[face]).sum(2)[corner]).max()<.0002
    assert np.max(abs(t[corner]-a.tri[corner]))<.00001
    t[corner]-=.008*win.n[face[corner]]
    stat['pane_loops']=int(corner.sum())
    bars,barq=course_breaks(a,win,level,t,cut,stat)
    sel=np.max(abs(t-a.tri),axis=(1,2))>1.e-7
    mask=sel&~cut
    n=a.n.copy()
    rotated=(np.linalg.norm(normal(t)-normal(a.tri),axis=1)>.00002)&mask
    if rotated.any():n[rotated]=flat(t[rotated])
    stat['tilted']+=int(rotated.sum())
    print(level,dict(stat),flush=True)
    after=Mesh(t[~cut].reshape(-1,3),np.arange((~cut).sum()*3).reshape(-1,3))
    if level==0:
        # Transfer only existing parts to the middle LOD. Bronze and sill UVs are
        # already on that same material. Retain three of five uprights per run.
        steps=[]
        for i,g in sorted(a.groups.items()):
            if not (11561<=i<11999):continue
            assert len(g)==12
            p=t[g];lo=p.min((0,1));hi=p.max((0,1))
            if abs(hi[2]-lo[2]-1.15)<.0001 and (abs(lo[0]-10.35)<.0001 or abs(lo[0]-10.99)<.0001):continue
            steps.extend(g)
        height=t[:,:,2];r1=abs(height)<.00005;r2=abs(height-.13225)<.00005
        pad=(r1|r2).all(1)&((r1.any(1)&r2.any(1))|r2.all(1)|(r1.all(1)&(abs(np.prod(np.ptp(t[:,:,:2],axis=1),axis=1)-.16)<.0001)))
        assert len(steps)==732 and pad.sum()==132 and not cut[pad].any()
        ids=np.r_[np.array(steps),np.flatnonzero(pad)]
        donor.append((t[ids],a.q[ids],n[ids]))
        xyz,uv,N=t[mask],a.q[mask],n[mask]
    else:
        p,u0,n0=donor[0];stat['mid_sill_triangles']=132;stat['mid_escape_triangles']=732
        xyz=np.r_[t[mask],p];uv=np.r_[a.q[mask],u0];N=np.r_[n[mask],n0]
        updated=np.r_[t[~cut],p]
        after=Mesh(updated.reshape(-1,3),np.arange(len(updated)*3).reshape(-1,3))
    xyz=np.r_[xyz,bars];uv=np.r_[uv,barq];N=np.r_[N,flat(bars)]
    updated=np.r_[t[~(sel|cut)],xyz]
    after=Mesh(updated.reshape(-1,3),np.arange(len(updated)*3).reshape(-1,3))
    res=a.write(out/'edits',np.flatnonzero(sel|cut),xyz,uv,N,eps=.0000001)
    return dict(operations=dict(stat),mesh=res,before=inspect(before)[0],after=inspect(after)[0])
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    donor=[]
    save(out/'lillie.json',[build(root,out,l,donor)for l in (0,1)])
