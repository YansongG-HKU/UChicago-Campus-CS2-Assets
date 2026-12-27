"""Restore the projected masonry and three glazed entrances in source coordinates."""
import numpy as np,sys
from pathlib import Path
from collections import Counter
from planting import asset
from review import j,save
from surface import components,Asset,normal,flat
from rays import Mesh
from guard8 import unsafe
from support_scan import tags
from plate_rays import inspect
from reg_plan import *

# The middle stack, its two neighbors, and the returns at the offsets
# were emitted twice. Distinguish the two independent floor pitches
# geometrically and restrict removal to the measured overlapping strips.
ZONES=[(-31.7874,-1,39.8218,53.47,28.),(-9.6651,1,-50.533,-39.3035,28.),
       (-9.6651,-1,53.47,61.7626,30.2),(8.5196,1,-39.3035,-20.386,30.2),
       (8.5196,1,49.9284,61.7626,30.2)]
# Zero-based polygons in the original near and middle models, paired
# first and last halves of each original triangulated quad run.
RETIRED=[
[(1164,1648),(22409,22883),(8621,8980),(29701,30052),(7085,7375),(28204,28488),
 (11702,12362),(32715,33330),(19945,20306),(40761,41112)],
[(345,486),(6739,6870),(2486,2590),(8720,8816),(2031,2118),(8299,8380),
 (3400,3589),(9567,9732),(5889,5994),(11878,11974)]]
FEET=[(14152,14198),(14999,15034),(14823,14847),(15351,15419),(16275,16310)]
def duplicates(t,l,win=False):
    x,y,z=t.mean(1).T;idx=np.arange(len(t))
    cut=np.zeros(len(t),bool)
    if win:
        ztop=t[:,:,2].max(1)
        for x0,s,y0,y1,H in ZONES:
            r=(x-x0)*s
            zone=(r>.0001)&(r<.003)&(y>=y0-.0001)&(y<=y1+.0001)
            cut|=zone&(np.min(abs(ztop[:,None]-(np.arange(1,6)*((H-1.)/5.)-.11)),1)>.0002)
        assert cut.sum()==316
    else:
        for r0,(i,j) in enumerate(RETIRED[l]):
            # FBX interleaves a few unrelated triangles from the first
            # west bay. Reject any corner outside the measured end strip.
            x,s,lo,hi,H=ZONES[r0//2]
            q=t[i:j+1]
            r=(q[:,:,0]-x)*s
            cut[i:j+1]=(r.min(1)>-.0001)&(r.max(1)<.97)&(q[:,:,1].min(1)>lo-.0001)&(q[:,:,1].max(1)<hi+.0001)
        if l:
            for i,j in FEET:
                for d in (0,2442):
                    s=np.arange(i+d,j+d+1)
                    cut[s[t[s,:,2].max(1)<.421]]=True
    return cut


def stage(t,l):
    cut=duplicates(t,l)
    n=normal(t);a=t[:,:,2].min(1);b=t[:,:,2].max(1)
    for h in [25.8,28.,30.2,17.3]:
        cut|=(abs(a-h+.07)<.00015)&(abs(b-h)<.00015)
    cut|=((np.isclose(a,28)&np.isclose(b,30.2))|(np.isclose(a,25.8)&np.isclose(b,28))|(np.isclose(a,17.3)&np.isclose(b,28)))
    cut|=(abs(t[:,:,1].mean(1)+43.)<.0002)&(a>17.299)&(n[:,1]<-.9999)
    # Two west returns share their upper bands with a different storey
    # module. Their near-level 38 cm stone feet have no second copy.
    if l==0:
        feet=(a<.0001)&(abs(b-.38)<.0001)
        assert np.sum(feet&cut)==80
        cut[feet]=False
    else:
        # Middle-only strips at 0..85 mm bridge the hollows between fins.
        ground=(abs(a)<.0001)&(abs(b-.085)<.0002)
        assert np.sum(ground&~cut)==86
        cut|=ground
    return cut

def patch(t,l):
    # Replace the split 7 cm parapet returns (many superimposed at the
    # offsets) with continuous flashing and union the top faces of the
    # fins at their intersecting corners. Keep the roof decks themselves.
    cut=stage(t,l)
    P,walls,risers,edges=skin(t)
    n=normal(t);z=t[:,:,2].mean(1);x,y,_=t.mean(1).T
    extras=[walls,risers]
    for h in [25.8,28.,30.2,17.3]:
        I=(n[:,2]>.99999)&(abs(z-h)<.0002)
        q=t[I&~cut,:,:2]
        cut[I]=True
        # The tops of both mechanical rooms are above 28.0. Only
        # the caps attached to the outside of an occupied slab are kept.
        env=sh.union_all([p for H,p in P if H==h])
        full=sh.union_all([p for H,p in P])
        top=sh.union_all(sh.polygons(q),grid_size=.0005)
        ring=sh.difference(env,env.buffer(-.017,join_style=2),grid_size=.0005)
        cover=sh.union_all([ring,sh.difference(top,full,grid_size=.0005)],grid_size=.0005)
        cover=sh.simplify(cover,.0011)
        for g in sh.get_parts(cover):
            if g.area<.00001:continue
            tr=tri(g,h)
            extras.append(tr)
        # Inner fascia, from the roof deck to the top cap.
        for g in sh.get_parts(env.buffer(-.017,join_style=2)):
            r=np.array(sh.orient_polygons(g).exterior.coords)
            for a,b in zip(r,r[1:]):
                if np.linalg.norm(a-b)>.005:extras.append(quad(b,a,h-.07,h))
    # Retire overlapping strips on top of the mid plinth, including the
    # duplicated wing. Their widths are only 25 mm.
    if l:
        cut|=(abs(z-.42)<.0001)&(n[:,2]>.9999)&(np.arange(len(t))<19796)
    return cut,extras
def equipment(p,m,l):
    for i in ([6340,6387] if l else [21170,21217]):
        g=m.groups[i]
        t=p[g];t[:,:,2][abs(t[:,:,2]-28.)<.0001]=27.926
        p[g]=t
    # The grille width is parameterised for an 18 m unit. Keep the
    # existing three bays on each long face within the actual 8/7 m housings.
    for i,cx,w in [((6351 if l else 21181),19.,8.),((6394 if l else 21224),32.,7.)]:
        for g in range(i,i+36,6):
            I=m.groups[g]
            p[I,:,0]=cx+(p[I,:,0]-cx)*(w-.4)/18.
    for i in ([6350,6393] if l else [21180,21223]):
        I=m.groups[i];assert len(I)==2
        # The 10 mm overlay has a dark roof finish. Keep a visible lip.
        a,b,c=p[I].min((0,1));x,y,z=p[I].max((0,1))
        v=np.array([[a,b],[x,b],[x,y],[a,y]])
        yield np.concatenate([quad(a,b,z-.012,z)for a,b in zip(v,np.roll(v,-1,axis=0))])
    if not l:
        for i in [21260,21272,21284,21296]:
            g=m.groups[i];q=p[g]
            q[:,:,2][q[:,:,2]<q[:,:,2].min()+.001]-=.119
            p[g]=q
def entry(p,l):
    for i in range(19976 if l else 47496,len(p),72):
        for offset in [24,36,60]:
            s=p[i+offset:i+offset+12,:,0]
            s[:]=np.where(s<s.mean(),s.min()+.07,s.max()-.07)
        s=p[i+48:i+60,:,2]
        s[:]=np.where(s>1.,2.985,.865)
def asmesh(t,q=None):
    return Mesh(t.reshape(-1,3),np.arange(len(t)*3).reshape(-1,3),q)

def groups(t):
    c=tags(t,[.001])[0]
    missing=set(c)-set(c[t[:,:,2].min(1)<.002])
    return [np.flatnonzero(c==k)for k in sorted(missing)]
def seat(p,cut,e,l):
    # Let the lightweight middle horizontal rails intersect the outer
    # fin by 4 mm. Other faces get two narrow end returns exactly along
    # the terminating vertical edge and into a rib or the new wall.
    t=np.concatenate([p[~cut]]+e)
    ix=np.where(~cut)[0];n=normal(t)
    stat=Counter()
    for g in groups(t):
        v=t[g];a,b=np.ptp(v[:,:,:2],axis=(0,1));h=np.ptp(v[:,:,2])
        d=abs(n[g].mean(0)).argmax()
        if l and h<.18 and len(g)<6:
            dist=.765 if abs(v[:,:,1].mean()+21.346)<.001 else .015
            p[ix[g]]-=n[g,None,:]*dist
            e.append(enclose(p[ix[g]]))
            stat['rails']+=1
            continue
        if len(g)>6:raise AssertionError(('unsupported panel',len(g),v.min((0,1)),v.max((0,1))))
        assert len(g)<=6,(len(g),v.min((0,1)),v.max((0,1)))
        # For a folded course both returns point back along the
        # direction of projection, independent of the slanted reveal.
        D=np.zeros(3)
        D[d]=np.sign(n[g,d].mean())
        depth=.033 if len(g)==6 else .066
        outer={}
        for vtx,f in zip(v,n[g]):
            for a,b in zip(vtx,np.roll(vtx,-1,axis=0)):
                if np.linalg.norm(a[:2]-b[:2])>.00005:continue
                if abs(a[2]-b[2])<.0001:continue
                key=tuple(np.sort(np.round([a,b],4),axis=0).flatten())
                if key in outer:del outer[key]
                else:outer[key]=(a,b,f)
        for a,b,f in outer.values():
            if len(g)!=6:D=f
            s=np.array([b,a,a-depth*D,b-depth*D])[[[0,1,2],[0,2,3]]]
            e.append(s)
        stat['course_ends']+=len(outer)
    return stat

def clip(v,q,bodies,edge):
    # Reject a candidate only after both bodies hide all its test
    # points behind the returns of an intersecting bay. A clear route
    # in either model, including grazing and rising views, protects it.
    from rays import points
    m=asmesh(v);nsteps=9
    R=np.array([[u,v,1-u-v]for u in np.linspace(.012,.988,nsteps)for v in np.linspace(.012,.98,nsteps) if u+v<.997])
    p,n,_=points(m,R);d=np.stack([-n[:,1],n[:,0],n[:,2]],1)
    live=np.zeros(len(p),bool)
    for shell in bodies:
        for side in [0,.5,-.5,1,-1,2,-2,4,-4]:
            for rise in (0,.7,4):
                r=~live
                direction=n[r]+side*d[r]+[0.,0.,rise]
                _,dist,_=shell.cast(p[r]+.000025*n[r],direction)
                live[r]=dist>1.1
    live=live.reshape(-1,len(R)).any(1)
    keep=np.ones(len(v),bool)
    # Use position stitching, not raw loop identity.
    for g in components(m.p,m.t,.0001):
        if not live[g].any():keep[g]=False
    nout=normal(v)
    # The upper 1.29 m sits behind the solid spandrel in both bodies.
    # Cut all three representations at its measured lower edge. Retain
    # the affine map on the part of each original room which remains.
    reduced=0
    for z in [24.69,26.89,29.09,16.19]:
        sel=abs(v[:,:,2].max(1)-z)<.00015
        r=np.repeat(sel,len(R))&(p[:,2]>z-1.289)
        for shell in bodies:
            _,probe,_=shell.cast(p[r]+.0001*n[r],n[r])
            assert np.mean(probe<.08)>.999
        reduced+=int((keep&sel).sum())
        dv=np.maximum(v[sel,:,2]-z+1.29,0.)
        a=np.argmax(abs(nout[sel,:2]),1)
        T=v[sel]
        X=np.stack([T[np.arange(len(T)),:,1-a],T[:,:,2]],2)
        delta=np.linalg.solve(X[:,1:]-X[:,:1],q[sel,1:]-q[sel,:1])
        q[sel]-=dv[:,:,None]*delta[:,1:2]
        v[sel,:,2]-=dv
    # Terminate the return lights on the actual backing, just out of
    # sight behind the mitre (0.012 m inside the original outline).
    for a,b,N,H in edge:
        ax=abs(N).argmax();h=1-ax
        sel=(nout[:,ax]*N[ax]>.999)&(abs(v[:,:,ax].mean(1)-a[ax])<.003)
        for x,y in [(a,b),(b,a)]:
            sign=np.sign(y[h]-x[h])
            if abs(x[h]+43.)<.0001 and h==1:continue
            inside=(abs(v[:,:,h]-x[h])<.00015)&sel[:,None]
            inside&=(sign*(v[:,:,h].mean(1)-x[h])>0.)[:,None]
            v[:,:,h][inside]=x[h]+sign*.014
    assert not unsafe(q[keep]).any()
    stats=dict(test_points_per_face=len(R),fully_obscured_triangles=int((~keep).sum()),cropped_top_triangles=reduced)
    return v[keep],q[keep],stats
def grille(p):
    v=p[:,:,1].mean(1)
    return (normal(p)[:,1]<-.999)&((abs(v+20.426)<.0002)|(abs(v+18.69835)<.0002))
def secondary(root):
    a=asset(root,K,0)
    use=grille(a.tri)&(a.tri[:,:,2].max(1)>1.)
    t=a.tri[use];q=a.q[use]
    assert len(t)==157
    return t,q
def verticals(root,v,q):
    # Keep each original room UV on both sides of the division. Cut
    # a 62 mm gap under each 70 mm mullion so the stone projects through
    # the coarser tier. No relocation into another area of the room atlas.
    m=asmesh(v);T,Q=secondary(root)
    a=T[(T[:,:,2].max(1)>10.)&(T[:,:,2].max(1)<11.)]
    columns=np.unique(np.c_[(a[:,:,0].min(1)+a[:,:,0].max(1))*.5,a[:,:,1].mean(1).round(3)].round(4),axis=0)
    assert len(columns)==15
    remove=[];panels=[];charts=[]
    for g in components(m.p,m.t,.0001):
        if len(g)!=2:continue
        t=v[g];x,y,z=t.min((0,1));X,Y,Z=t.max((0,1))
        if X-x<1.4 or Z-z<1. or abs(Y-y)>.0001:continue
        bars=[u for u,b in columns if abs(b-y)<.045 and x<u<X]
        if not bars:continue
        assert len(bars)==3 and abs(m.n[g[0],1]+1)<.0001
        xy=t[:,:,[0,2]].reshape(-1,2)
        fit=np.c_[xy,np.ones(len(xy))]
        r=np.linalg.lstsq(fit,q[g].reshape(-1,2),rcond=None)[0]
        assert np.max(abs(fit@r-q[g].reshape(-1,2)))<.000001
        remove.extend(g)
        for A,B in zip([x]+[u+.031 for u in bars],[u-.031 for u in bars]+[X]):
            s=quad([A,y],[B,y],z,Z)
            panels.append(s)
            charts.append(s[:,:,[0,2]]@r[:2]+r[2])
    ids=np.ones(len(v),bool);ids[remove]=False
    assert len(remove)==44
    return np.concatenate([v[ids]]+panels),np.concatenate([q[ids]]+charts),len(remove)//2
def windows(root,out,l,bodies,edges):
    W=Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,'_Win')
    cut=duplicates(W.tri,l,True);I=np.flatnonzero(~cut)
    q=W.q[I].copy();v=W.tri[I].copy();n=normal(v)
    stat=Counter()
    for g in components(W.p,W.t[I],.00012):
        T=v[g];Q=q[g];S=I[g]
        a=T.min((0,1));b=T.max((0,1));N=n[g[0]]
        assert abs(N).max()>.9999
        x=int(np.argmax(abs(N)));y=1-x
        # Seat the two sections 3 mm either side of the -43 m joint.
        # The original floats cross at that corner after FBX rotation.
        if x==0 and a[0]>42.:
            T[:,:,1][abs(T[:,:,1]+43.)<.0002]=-43.+(.003 if T[:,:,1].mean()>-43. else -.003)
        # On the five duplicated runs, the first storey had been split
        # into independent sliver UVs. Restore one continuous map within
        # the precise room limits, as on the intact storeys above.
        if ((S.min()>=610 and S.max()<746) or (S.min()>=926 and S.max()<1126) or (S.min()>=1286 and S.max()<1582)) and a[2]<.4:
            assert all(np.ptp(T[:,:,x],axis=1)<.00002)
            lo=Q.min((0,1));hi=Q.max((0,1))
            assert np.all(np.floor(lo*5)==np.floor(hi*5))
            # Preserve the room and aspect. The 2- and 4-triangle
            # rectangles are complete after discarding the wrong pitch.
            assert len(g) in (2,4)
            t=np.array([[[0.,0.],[1.,0.],[1.,1.]],[[0.,0.],[1.,1.],[0.,1.]]])
            A=a[y]+t[:,:,0]*(b[y]-a[y]);Z=a[2]+t[:,:,1]*(b[2]-a[2])
            if N[x]*(1 if x==0 else -1)<0.:A=(a[y]+b[y])-A
            T[:2,:,y]=A;T[:2,:,2]=Z
            T[:2,:,x]=T[:,:,x].mean()
            Q[:2]=lo+t*(hi-lo)
            if len(g)>2:cut[S[2:]]=True
            stat['continuous_rooms']+=1
        if unsafe(Q[:2]).any():
            lo=Q[:2].min((0,1));hi=Q[:2].max((0,1));cx=(lo[0]+hi[0])/2.
            assert hi[0]-lo[0]<.0005
            Q[:2,:,0]=cx+(Q[:2,:,0]-cx)*(.00053/(hi[0]-lo[0]))
            assert np.all(np.floor(lo*5)==np.floor(Q[:2]*5))
            stat['stabilised']+=1
        v[g]=T;q[g]=Q
    ok=~cut[I];P=v[ok];Q=q[ok]
    assert not unsafe(Q).any(),np.flatnonzero(unsafe(Q))
    assert np.all(np.sum(normal(P)*n[ok],1)>.99999)
    P,Q,notes=clip(P,Q,bodies,edges)
    P,Q,stat['divided_grids']=verticals(root,P,Q)
    assert not unsafe(Q).any()
    stat.update(notes)
    rec=W.write(out/'edits',np.arange(len(W.t)),P,Q,flat(P),eps=.0000001)
    return dict(window=rec,changes=dict(stat))

def nearparts(root):
    near=asset(root,K,0)
    ids=np.r_[np.arange(50110,50254),*(near.groups[i]for i in range(21260,21307,6))]
    v=near.tri[ids].copy();u=near.q[ids]
    for base in (25.845,28.045,30.245):
        v[:,:,2][abs(v[:,:,2]-base)<.0001]-=.119
    return v,u
def glazing(root,out):
    def g(l):return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,'_Gls')
    s=g(1);f=g(2)
    assert len(f.t)==len(s.t)==108 and np.array_equal(f.t,s.t)
    assert np.max(abs(s.tri-f.tri-[0,.5165,0]))<.017
    return f.write(out/'edits',np.arange(108),s.tri,s.q,s.n,eps=.0000001)
def enclose(v):
    # Close the rear and side of the middle rails to avoid an exposed
    # back on acute views between the projected fins.
    from stpaul_shell import box
    n=normal(v)[0];a=v.min((0,1));b=v.max((0,1));pt=a-.009*n
    lo=np.minimum(a,pt);hi=np.maximum(b,b-.009*n)
    B=box(lo[0],hi[0],lo[1],hi[1],lo[2],hi[2])
    return B[(normal(B)@n)<.9]
def close_midrails(t,cut,e):
    # Close the long 85 mm-high middle strips independently. Adjacent
    # decks on the east wall step in Z. Extruding the combined bounds
    # closes their silhouette with the wrong section.
    F=normal(t)
    ids=np.where((abs(np.ptp(t[:,:,2],axis=1)-.085)<.00023)&(abs(F[:,2])<.005)&~cut)[0]
    rows={}
    for i in ids:
        p=t[i];key=tuple(np.r_[p.min(0),p.max(0)].round(4))
        rows.setdefault(key,[]).append(i)
    assert len(rows)==262
    for g in rows.values():
        assert len(g)==2
        n=F[g[0]];axis=np.argmax(abs(n));h=1-axis
        dist=.765 if abs(t[g,:,1].mean()+21.346)<.001 else .015
        a=t[g].copy()-dist*n
        v=a[:,:,h];v[:]+=np.where(v<v.mean(),.008,-.008)
        if abs(n[0])>.9:
            z=a[:,:,2]
            z[:]=np.where(z<z.mean(),np.where(abs(z)<.0001,z,z+.002),z-.002)
        t[g]=a
        e.append(enclose(a))
    return len(rows)
def recess():
    # Inner jambs along the existing 4.67 m vestibule. Hide the back
    # of the reentrant folds in the view through each glazed aperture.
    r=[]
    for x,X in DOORS:
        r.append(quad([x+.002,-20.36],[x+.002,-15.685],.84,4.25))
        r.append(quad([X-.002,-15.685],[X-.002,-20.36],.84,4.25))
    return np.concatenate(r)
def lower(p,cut,e,l):
    P=plan(p);V=sh.union_all([a for _,a in P])
    # Close the bottom on the actual 0 m sections of the flutes. Keep
    # the recessed south entrance and the separate stair footprint clear.
    body=np.arange(len(p))<[47280,19796][l]
    cut|=body&(p[:,:,2].max(1)<.0001)
    f=np.argsort(p[:,:,2],axis=1)
    m=np.sort(p[:,:,2],axis=1)
    i=np.where(body&~cut&(m[:,1]<.0001)&(m[:,2]>.18))[0]
    segments=p[i[:,None],f[i,:2],:2]
    edges=sh.linestrings(segments[np.ptp(segments,axis=1).max(1)>.0005])
    cells=sh.get_parts(sh.union_all([sh.boundary(V),*edges],grid_size=.001))
    floor=sh.union_all(sh.get_parts(sh.polygonize(cells)),grid_size=.001)
    assert abs(floor.area-9596.375)<.05
    stairs=sh.box(8.9,-21.0375,28.2,-20.3475)
    plate=sh.difference(sh.set_precision(floor,0).simplify(.0012),stairs)
    e.append(tri(plate,0.,False))

def build(root,out,l):
    m=asset(root,K,l)
    assert len(m.t)==[50470,22950][l]
    begin=[47280,19796][l];end=begin+2758
    # These 2758 coincident underlays reproduce _Win to within 0.81 mm.
    # Replace with a continuous curtain backing. The original 4.69 m
    # vestibule, glass and door frames remain independently testable.
    I=np.r_[0:begin,end:len(m.t)]
    p=m.tri[I].copy()
    cut,e=patch(p,l)
    entry(p,l);e.extend(equipment(p,m,l))
    lower(p,cut,e,l)
    e.append(recess())
    longbars=close_midrails(p,cut,e) if l else 0
    if not l:cut|=grille(p)&(p[:,:,2].max(1)<1.)
    if l:
        additions,maps=secondary(root)
        t=np.concatenate([p,additions])
        seats=seat(t,np.r_[cut,np.zeros(len(additions),bool)],e,l)
    else:seats=seat(p,cut,e,l)
    seats['closed_rails']=longbars
    if l:cut[19868:19976]=True
    extra=np.concatenate(e)
    ids=np.where((np.max(abs(p-m.tri[I]),axis=(1,2))>1.e-8)&~cut)[0]
    Q=np.concatenate([m.q[I[ids]],uv(extra)])
    P=np.concatenate([p[ids],extra])
    if l:
        stairs,stone=nearparts(root)
        P=np.concatenate([P,stairs,additions]);Q=np.concatenate([Q,stone,maps])
    rec=m.write(out/'edits',np.r_[np.arange(begin,end),I[cut],I[ids]],P,Q,flat(P),eps=.0000001)
    return dict(body=rec,seats=dict(seats)),asmesh(np.concatenate([p[~cut],extra])),skin(m.tri)[3]
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    data,bodies,edges=zip(*(build(root,out,l)for l in (0,1)))
    for l in (0,1):data[l].update(windows(root,out,l,bodies,edges[l]))
    data[1]['glass']=glazing(root,out)
    save(out/'reg.json',data)
