"""Restore Bartlett's tracery, piers and north arch on the exported meshes."""
from bart_plan import *
from pane_fan import tryfan
from support_scan import tags
from glass_metrics import measure
from plate_rays import inspect
import sys

def panes(root,out,l):
    # The far file omits some of the octagonal lights. Use exactly
    # the same exposed panes and chart order on the three tiers.
    W=asset(root,0,'_Win');f=asset(root,l,'_Win')
    a=W.tri.copy();uv=W.q.copy();n=W.n.copy()
    valid=np.ones(len(a),bool)
    repairs=[];changes=[]
    for k,g in sorted(W.groups.items()):
        p=a[g]
        if inside(p):
            valid[g]=False
            continue
        if unsafe(uv[g]).any():
            ok,info=tryfan(W.t[g],W.p,uv[g],n[g])
            assert ok,(k,info)
            ids,uv[g],n[g],error=info
            a[g]=W.p[ids]
            repairs.append([int(k),float(error)])
        if k==538:
            # The East arch continued straight into two diagonal tower
            # walls. Terminate it at the tangent points of both returns.
            assert np.allclose(p[:,:,0],13.875)
            a[g,:,1]=1.42+(p[:,:,1]-1.42)*(2.82/2.9)
            changes.append(k)
    assert sum(~valid)==36 and len(repairs)==2 and len(changes)==1
    r=f.write(out/'edits',np.arange(len(f.t)),a[valid],uv[valid],n[valid],eps=1.e-7)
    r.update(buried_in_connector=int(sum(~valid)//2),fans=repairs)
    return r
def glass(root,out,l):
    f=asset(root,l,'_Gls')
    t,q=skylight()
    return f.write(out/'edits',np.arange(len(f.t)),t,q,flat(t))
def loose(t):
    z=tags(t,[.001])[0]
    return [np.where(z==i)[0] for i in sorted(set(z)-set(z[t[:,:,2].min(1)<.002]))]
def extrude(t,d):
    # Boundary of a planar opening. Include the 25-face arched portal.
    rev={}
    for s in t:
        for a,b in zip(s,np.roll(s,-1,axis=0)):
            x,y=tuple(a.round(5)),tuple(b.round(5))
            if (y,x) in rev:del rev[(y,x)]
            else:rev[x,y]=a,b
    return np.concatenate([panel(b,a,a+d,b+d) for a,b in rev.values()])
def position(q):
    # Return a horizontal outward normal and distance to the original
    # host plane. Octagons use the nearest face, not the circumradius.
    a=q.min((0,1));b=q.max((0,1))
    x,y,z=(a+b)*.5
    if y<-28.8:return np.array([0.,-1.,0.]),29.06
    if y>31.94:return np.array([0.,1.,0.]),31.9
    n=np.array([np.sign(x),0.,0.])
    if y<-5.2 or y>8.45:return n,12.192
    if len(q)==25 or b[1]-a[1]>2.5 or (abs(x)>13.99 and -2.3<y<5.14 and 17.8<z<18.91):return n,13.808
    if abs(x)>14. and -.75<y<3.67:return n,13.808
    X,Y=min(TOWERS,key=lambda t:np.linalg.norm(np.array(t)-[x,y]))
    theta=np.arctan2(y-Y,x-X)
    a=np.pi/4.*(np.floor(theta/(np.pi/4.))+.5)
    n=np.array([np.cos(a),np.sin(a),0.])
    return n,n[0]*X+n[1]*Y+1.68*np.cos(np.pi/8.)

def fit(t):
    # Take the return from a measured vertical jamb or one of
    # the outer vertices of a moulding in its own tangent plane.
    n,D=position(t)
    q=t.reshape(-1,3);s=q@n-D
    if len(t) in [2,25]:
        assert np.ptp(s)<.0002
        return extrude(t,-n*(s.mean()+.004))
    assert .008<s.min() and s.max()<.45,(s.min(),s.max())
    h=np.array([-n[1],n[0],0.]);z=np.array([0.,0.,1.])
    v=q@h;a,b=v.min(),v.max()
    if len(t)>850 and abs(n[0])>.999 and abs(b-a-4.21)<.001:
        # The near frame shares an island with the 16 m high downpipes.
        # Use the 240 mm masonry jamb, not a pipe, to define both reveals.
        assert abs(D-12.192)<.0001
        T=np.stack([n,h,z])
        return np.concatenate([box(D-.004,12.302,k-.041,k+.041,9.018,13.18)@T for k in [a+.12,b-.12]])
    T=np.stack([n,h,z])
    segments=t-np.roll(t,1,axis=1)
    mask=(np.abs(segments[:,:,2])>.25)&(np.max(np.abs(segments[:,:,:2]),axis=2)<.00005)
    foot=t[mask];span=segments[mask][:,2]
    add=[]
    for sign in ([-1,1]if b-a>.20 else[-1]):
        if len(foot):
            # Support the longest outer upright in this half and stay
            # just inside its width. Avoid filling the pane in between.
            cand=(foot@h-(a+b)*.5)*sign
            ok=cand>(b-a)*.25
            if not ok.any():ok=cand>-.001
            dist=np.minimum(cand,np.ones(len(foot))*(b-a)*.475)
            idx=int(np.argmax(np.where(ok,abs(span)+dist*.23,-1.)))
            u=foot[idx];w=abs(span[idx]);k=u@h
            k=np.clip(k,a+.047,b-.047) if b-a>.12 else (a+b)*.5
            L=sorted([u[2],u[2]-span[idx]])
            lo=L[0]+min(w*.19,.095);hi=L[1]-min(w*.19,.095)
            depth=u@n-D
            m=np.max([.013,min(.035,(b-a)/6.)])
            depth=np.clip(depth+.011,s.min()+.029,s.min()+.135)
        else:
            # Rounded finials and medallions. Seat a narrow pair of
            # returns on the measured rim, not through the centre.
            r=np.argmax(sign*v)
            m=min(.023,(b-a)*.12)
            k=v[r]-sign*m
            lo=q[r,2]-.013;hi=q[r,2]+.013
            depth=s[r]+.005
        add.append(box(D-.004,D+depth,k-m,k+m,lo,hi)@T)
    return np.concatenate(add)
def grilles(root):
    m=asset(root,0);ix=[]
    for g in m.groups.values():
        a=m.tri[g]
        if a[:,:,2].max()<1. and abs(a[:,:,0]).min()>12.2 and abs(a[:,:,0]).max()<12.51:
            ix.extend(g)
    assert len(ix)==1952
    t=m.tri[ix];u=m.q[ix]
    e=np.concatenate([fit(t[g])for g in loose(t) if len(g)==2])
    assert len(e)==128
    return np.concatenate([t,e]),np.concatenate([u,stone(e,True)])
def body(root,out,l):
    m=asset(root,l)
    w=asset(root,l,'_Win')
    b=len(m.tri)-len(w.t)
    p=m.tri[:b]
    q=m.q[:b]
    delta=w.tri-m.tri[b:]
    R=normal(w.tri)
    d=np.sum(delta*R[:,None,:],axis=2)
    assert np.max(abs(delta-d[:,:,None]*R[:,None,:]))<.00001 and np.min(d)>.0019 and np.max(d)<.00601
    t=p.copy()
    cut=(np.max(abs(p[:,:,2]-16.8),1)<.00015)&(normal(p)[:,2]<-.999)
    assert cut.sum()==64
    cut[198:204]=True
    # Pull the two barely overlapping ridge ends 12 mm inside.
    rid=m.group(204)
    assert len(rid)==12
    t[rid,:,1]=np.clip(t[rid,:,1],-29.218,32.058)
    extras=[];counts=Counter()
    for g in loose(p):
        if inside(t[g]):
            counts['internal']+=1;cut[g]=True
            continue
        add=fit(t[g]);extras.append(add)
        counts['face_returns' if len(g)<=25 and len(g)!=12 else 'carvings' if len(g)==144 else 'mouldings']+=1
    E=np.concatenate(extras)
    F=north(True)
    static=np.zeros(len(t),bool)
    for g in m.groups.values():
        if min(g)>=b or len(g)!=12:continue
        A=t[g].min((0,1));B=t[g].max((0,1))
        if abs(A[0])>14 and abs(A[1]+B[1]-2.84)<.0001 and B[2]<.601 and A[2]>=-.00001:static[g]=True
    assert static.sum()==96,static.sum()
    cut|=static
    S=stairs()
    a=np.concatenate([t[rid],F,E,S])
    u=np.concatenate([q[rid],coursed(F),stone(E,True),stone(S,True)])
    if l:
        P,U=grilles(root)
        a=np.concatenate([a,P]);u=np.concatenate([u,U]);counts["low_grilles"]=16
    cut[rid]=True
    assert not unsafe(u).any()
    info=m.write(out/'edits',np.r_[np.where(cut)[0],b:len(m.tri)],a,u,eps=1.e-7)
    return dict(mesh=info,anchors=dict(counts),old_backing_count=len(w.t))
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    data=[]
    for l in range(3):
        record=body(root,out,l) if l<2 else {}
        record['windows']=panes(root,out,l)
        record['glass']=glass(root,out,l)
        data.append(record)
    save(out/'bart.json',data)
