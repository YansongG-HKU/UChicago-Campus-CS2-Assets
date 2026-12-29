"""Restore caps at horizontal returns while retaining the measured curtain plane and window clearances."""
from reg_sole import *
from reg_flute import fin,flush
from reg_band import edges
from reg_join import merge
from reg_jamb import reveals
from reg_ends import back,seat
from reg_corner import groove,corners
from reg_ledge import patches,shoulder
def covers(shapes):
    planes=[];charts=[]
    for z in sorted(shapes):
        hi,lo=[sh.union_all(shapes[z][i],grid_size=.00001) for i in [True,False]]
        for surface,opposite,up in [(hi,lo,True),(lo,hi,False)]:
            geom=sh.simplify(sh.difference(surface,opposite,grid_size=.00001),.00028 if z==.38 else .00005)
            for r in sh.get_parts(geom):
                if r.area<.00000025:continue
                t=tri(r,z,up)
                # Keep continuous UVs across adjacent triangles of the same limestone return.
                xy=t[:,:,:2]*[1.,1. if up else -1.]
                q=.0045+(xy-xy.min((0,1)))*np.minimum(.45/np.ptp(xy,(0,1)),.14)
                planes.append(t);charts.append(q)
    return np.vstack(planes),np.vstack(charts)
def ribs(a,t,floor):
    n=normal(t);z=t[:,:,2]
    # Locate only the short flat facings left between the 950 mm ribs.
    upper=t[(abs(z.min(1)-.38)<.0001)&(z.max(1)>1.)&(abs(n[:,2])<.001)]
    mids=wall_lines(floor)
    edges=wall_lines(upper)
    src=sh.linestrings(mids);run=sh.linestrings(edges)
    cut=sh.union_all(run).buffer(.00012,cap_style=3)
    dry=sh.difference(src,cut)
    out=[]
    for g in dry:
        for seg in sh.get_parts(g):
            if seg.length<.001:continue
            x,y=np.array(seg.coords)[[0,-1]]
            r=y-x
            if min(abs(r))>.00015:continue
            u=(r/np.linalg.norm(r)).round(3)
            D=u[[1,0]]*[1,-1]
            v=(x+y)/2
            if not np.all(np.isfinite(v)):continue
            a0=x;b0=y
            low=np.min([a0,b0,a0-.014*D,b0-.014*D],axis=0)
            high=np.max([a0,b0,a0-.014*D,b0-.014*D],axis=0)
            out.append(sh.box(*low,*high))
    return out

def wall_lines(t):
    z=t[:,:,2];i=np.flatnonzero(np.median(z,axis=1)<z.min(1)+.0001)
    s=np.argmin(z[i]+np.where(np.roll(z[i],-1,axis=1)>z[i].min(1)[:,None]+.0001,1000.,0.),axis=1)
    return t[i[:,None],np.column_stack((s,(s+1)%3)),:2]
def panels(a,t,floor):
    n=normal(t)
    shapes=defaultdict(lambda:{False:[],True:[]});note=Counter()
    extras=[]
    trim=[]
    shapes[.38][True].extend(ribs(a,t,floor))
    for key,I in a.groups.items():
        if len(I) not in (2,4,6,7,8,9):continue
        g=t[I].copy();lo=g.min((0,1));hi=g.max((0,1))
        depth=hi-lo
        h=round(float(depth[2]),3)
        if h not in (.06,1.29,.38,2.4,3.62,4.91,2.09):continue
        if h==.38 and lo[2]<.001:continue
        if (abs(n[I,2])>.001).any():continue
        w=int(np.argmin(abs(depth[:2]-.066))) if len(I)>=6 else int(np.argmin(depth[:2]));dir0=np.zeros(2);dir0[w]=np.sign(n[I,w].mean())
        if abs(depth[w]-.066)<.0001 and len(I)>=6:
            if h!=1.29:g[:,:,2]=g[:,:,2].round(4)
            if h==.06:g[:,:,:2]=g[:,:,:2].round(5)
            t[I]=g;trim.extend(I)
            lo=g.min((0,1));hi=g.max((0,1))
            if h==2.4:
                # The inside edge of the upper return had protruded over the parapet.
                target=.0395
                u=g[:,:,w];rear=(abs(u-u.mean())>.001)&((u-u.mean())*dir0[w]<0)
                u[rear]+=dir0[w]*(.066-target)
                t[I]=g
                lo=g.min((0,1));hi=g.max((0,1))
        elif (key in [7699,1945,1937,2606] or (abs(depth[1]-1.002)<.001 and -21.<lo[1]<-19.))and depth[w]<.00005 and h in (1.29,2.4,.06,.38)and len(I)in(2,4):
            step={.06:.049,1.29:.0345,2.4:.0395,.38:.0395}[h]
            # Upper singles are set back 20 mm or 25 mm out from the survey line.
            p=lo[:2].copy();r=hi[:2].copy()
            p[w]=r[w]=g[:,:,w].mean()
            if (r[1-w]-p[1-w])*dir0[w]*(1 if w==0 else -1)<0:p,r=r,p
            a0=p-step*dir0;b0=r-step*dir0
            extras.extend([quad(a0,p,lo[2],hi[2]),quad(r,b0,lo[2],hi[2])])
            lo[w]=min(lo[w],a0[w]);hi[w]=max(hi[w],a0[w])
        else:continue
        note[h]+=1
        for sign in (True,False):
            z=round(float((hi if sign else lo)[2]),4)
            if h==2.09 and not sign:continue
            if z<.005 or z in [25.8,28.,30.2,17.3]:continue
            shapes[z][sign].append(sh.box(*lo[:2],*hi[:2]))
    if not a.level:note["corners"]=corners(a,t,shapes)
    tops,uvs=covers(shapes)
    if extras:
        x=np.vstack(extras);tops=np.vstack([tops,x]);uvs=np.vstack([uvs,uv(x)])
    return tops,uvs,trim,dict(note)
def final(d,l,margin=.00045):
    a=asset(d,R,l);b=asset(d,R,0)
    t=a.tri.copy();s=t.mean(1);z=t[:,:,2]
    mask=(abs(s[:,1]+42.994)<.0003)&(z.min(1)>17.22)&(np.ptp(t[:,:,0],axis=1)>8.)
    i=np.flatnonzero(mask)
    assert len(i)==2
    i=np.arange(i[0],i[0]+8)
    T=shoulder(t,i,.00655,.006)
    # Terminate the south cut at the two actual backing wall planes.
    x0=T[i[:2],:,0]
    T[i[:2],:,0]=np.where(x0<x0.mean(),43.0396,51.4636)
    T[i[:2],:,1]=-43.
    oldroof,x,roofnote=patches(T,l,.037,margin)
    oldfloor,y=sole(d,l)
    base=foot(t)[0];new=foot(b.tri)[0];v=b.tri[new].copy()
    v[:,:,2]=v[:,:,2].round(4)
    meet=np.flatnonzero((np.abs(T[:,:,2].min(1)-.38)<.0001)&(T[:,:,2].max(1)>1.))
    u=T[meet].copy();u[:,:,2][abs(u[:,:,2]-.38)<.0001]=.38;T[meet]=u
    tops,uvs,trim,counts=panels(a,T,v)
    trim=np.unique(np.r_[trim,meet]).astype(int)
    if l==0:
        lip,colors=edges(a)
        tops=np.vstack([tops,lip]);uvs=np.vstack([uvs,colors])
    assert not np.intersect1d(base,trim).size
    if not l:
        # Portions of the metal courses were baked with a minute transform
        # about X. Seat the horizontal edges exactly on the new returns.
        dark=np.flatnonzero(abs(np.ptp(T[:,:,2],1)-.05)<.0001)
        assert len(dark)==7348
        tmp=T[dark].copy();tmp[:,:,2]=tmp[:,:,2].round(4);tmp[:,:,:2]=tmp[:,:,:2].round(5)
        T[dark]=tmp;trim=np.union1d(trim,dark)
    # The projecting lid and its supporting rim share a common top surface.
    for h in (29.41,29.11):
        ids=np.flatnonzero(np.min(abs(T[:,:,2]-h),axis=1)<.0001)
        s=T[ids].copy();u=s[:,:,2];u[abs(u-h)<.0001]=h
        T[ids]=s;trim=np.union1d(trim,ids)
    heights=[25.8,28.,30.2,17.3]
    Z=T[:,:,2]
    rim=np.flatnonzero((np.min(abs(Z.max(1)[:,None]-heights),axis=1)<.00015)&(abs(normal(T)[:,2])<.01))
    rim=rim[~np.isin(rim,i)]
    u=T[rim].copy();H=u[:,:,2];K=abs(H-H.max(1)[:,None])<.0001
    H[K]=H[K].round(4)
    T[rim]=u;trim=np.union1d(trim,rim)
    if l:
        bars,counts["rail_boxes"]=groove(a,T)
        trim=np.union1d(trim,bars)
    # The band ends sit in the same vertical plane as the wing step.
    # Stop them at the measured ends of the backing, not beyond them.
    X,Y,Z=T.transpose(2,0,1)
    reach=np.flatnonzero((abs(Y+43.).max(1)<.00008)&(X.min(1)>42.9)&(X.max(1)<51.6)&
                         (Z.min(1)>17.25)&(np.ptp(X,axis=1)<.070)&(normal(T)[:,1]<-.99))
    assert len(reach)==(12 if not l else 8),len(reach)
    g=T[reach].copy()
    edge=g[:,:,0];edge[:]=np.where(edge<48.,np.minimum(edge,43.0396),np.maximum(edge,51.4636))
    g[:,:,1]=-43.
    g[:,:,2]=g[:,:,2].round(4)
    T[reach]=g;trim=np.union1d(trim,reach)
    omit,wall=back(t)
    trim=np.setdiff1d(trim,omit)
    e=np.vstack([fin(t),reveals(t),wall])
    if not l:
        # Only the 0.49 m course and 1.11 m crown are flush on this corner.
        # The other projecting bands have their own side returns.
        ends=[quad([a0,-43.],[a1,-43.],z,Z)
              for a0,a1 in [(43.02759,43.0396),(51.4636,51.4756)]
              for z,Z in [(21.49,21.98),(26.89,28.)]]
        e=np.vstack([e,*ends])
    tops=np.vstack([tops,e]);uvs=np.vstack([uvs,uv(e)])
    drop=np.unique(np.r_[omit,oldroof,oldfloor,i,base,np.asarray(trim,int)])
    keep=np.setdiff1d(np.arange(len(t)),drop)
    add=np.vstack([x,y,T[i],v,T[trim],tops])
    maps=np.vstack([uv(x),uv(y),a.q[i],b.q[new],a.q[trim],uvs])
    oldkeep=keep.copy()
    data=np.vstack([t[keep],add]);colors=np.vstack([a.q[keep],maps]);norms=np.vstack([a.n[keep],flat(add)])
    joins={}
    if not l:
        data,colors,current,joins=merge(data,colors)
        keep=oldkeep[current[current<len(keep)]]
        norms=np.vstack([norms[current],flat(data[len(current):])])
    ids,joined=flush(data,t)
    norms[ids]=flat(data[ids])
    adjusted,charted=seat(data)
    norms[adjusted]=flat(data[adjusted])
    return data,colors,norms,dict(joins=joins,registered=joined,seated=charted,
        original=keep,changed=drop,notes=roofnote,panels={str(k):v for k,v in counts.items()},floor=len(y),foot=len(v),covers=len(tops),trimmed=len(trim))
