"""Reuse near charts on the distant facade, clipped to the octagon section or the portal."""
from st_cut import *
from plane_clip import triangulate
from shapely.geometry import box
import shapely as sh
def portal(t,q):
    lo,hi=bounds(t)
    keep=np.zeros(len(t),bool)
    if len(t)>2:
        keep=(t[:,:,2]<12.01).sum(1)<2
        assert np.sum(~keep)==1
    frames=sh.MultiPoint(t[~keep][:,:,[0,2]].reshape(-1,2)).convex_hull
    region=frames-box(-2.645,-.5,3.755,12.225)
    Y=triangulate(region)
    # Refill UV using the original triangle containing each local corner.
    J=np.dstack([t[:,:,[0,2]],np.ones((len(t),3))])
    p=np.c_[Y.reshape(-1,2),np.ones(3*len(Y))]
    b=p@np.linalg.inv(J);k=np.argmax(b.min(2),axis=0)
    r=b[k,np.arange(len(p))]
    assert r.min()>-.0005,r.min()
    Q=np.einsum('ij,ijk->ik',r,q[k]).reshape(-1,3,2)
    T=np.dstack([Y,np.full((len(Y),3),-23.533)])[:,:,[0,2,1]]
    assert min(normal(T)[:,1])<-.99
    return np.vstack([t[keep],T]),np.vstack([q[keep],Q])
def process(w):
    clips=dict(spans(w,True))
    A=[];B=[];S=[];detail={}
    for i,v in sorted(w.groups.items()):
        t=w.tri[v].copy();q=w.q[v].copy()
        n=normal(t)[0];ax=abs(n).argmax();sgn=int(np.sign(n[ax]))
        assert abs(n[ax])>.99999
        original=area(t)
        if abs(t[0,0,ax])>9.:
            t[:,:,ax]={(0,1):11.405,(0,-1):-10.295,(1,1):29.825,(1,-1):-23.515}[ax,sgn]+.018*sgn
        change=0.
        if i in clips:
            f=clips[i]
            if f(t.reshape(-1,3)).min()<0:
                t,q,loss,old=clip(t,q,f)
                assert len(t)
                q,change=robust(t,q,lambda p:abs(f(p[None])[0])<.000001)
        if i in (295,575):
            t,q=portal(t,q)
            q,change=robust(t,q,lambda p:abs(abs(p[0]-.555)-3.20)<.0001)
        if len(t)!=len(v)or change or abs(area(t)-original)>.00001:
            detail[str(i)]=dict(old=len(v),new=len(t),old_m2=float(original),new_m2=float(area(t)),uv_change=change)
        assert np.min(normal(t)@n)>.99995 and sign_ok(q)
        A.extend(t);B.extend(q);S.extend([i]*len(t))
    return np.asarray(A),np.asarray(B),S,detail
def build(d,out):
    w=raw(d,0,'_Win')
    a,b,s,detail=process(w)
    m=raw(d,2,'_Win')
    data=m.write(out/'edits',np.arange(len(m.t)),a,b,None,s,1.e-7)
    data.update(panes=detail)
    savej(out/'records'/K/'far-lights.json',data)
    print(len(a),detail,flush=True)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
