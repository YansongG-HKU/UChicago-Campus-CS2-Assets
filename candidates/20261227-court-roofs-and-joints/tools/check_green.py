"""Reopen audit for Green's door and the reversed mid-range reveals at Green and Kelly."""
from quad_audit import levels,grid,total
from winding_audit import incidence,orientation
from scipy.spatial import cKDTree
import numpy as np,sys
from pathlib import Path
from review import save,j
def gate(m):
    # Test centres away from door furniture, sill and the arched top.
    y,z=grid(11.691,13.909,.47,3.205,131,147)
    keep=(abs(y-12.8)>.06)&((abs(z-1.6)>.17)|(abs(abs(y-12.8)-.5875)>.17))
    p=np.c_[np.full(keep.sum(),-4.8),y[keep],z[keep]]
    def fire(p,d):
        return m.cast(p,np.broadcast_to(d,p.shape))
    ids,t,W=fire(p,[1.,0.,0.]);uv=m.sample(ids,W)
    wood=(ids>=0)&(uv[:,0]>.75)&(uv[:,1]>.5)&(uv[:,1]<.75)
    anchors=[]
    for y0 in (11.25,14.35):
        # Lamp backs should overlap the bearing jamb on the wall side.
        u,h=grid(.023,.125,2.34,2.86,17,35)
        Y=y0+np.sign(12.8-y0)*u.ravel()
        p0=np.c_[np.full(u.size,-3.619),Y,h.ravel()]
        i,d,w=fire(p0,[1.,0.,0.])
        q=np.c_[np.full(u.size,-4.5),Y,h.ravel()]
        a,b,r=fire(q,[1.,0.,0.])
        anchors.append(dict(tests=u.size,at_jamb=total(abs(d-.002)<.0002),lamp_visible=total(abs(b-.65)<.0002)))
    high,yp=grid(4.24,4.51,11.30,14.30,7,59)
    u=np.c_[np.full(yp.size,-3.46),yp.ravel(),high.ravel()]
    a,b,r=fire(u,[0.,0.,1.])
    slab=[]
    for x,z0 in [(-4.52,.18),(-4.04,.35)]:
        p=np.c_[np.full(101,x),np.linspace(11.5,14.1,101),np.full(101,.55)]
        _,d,_=fire(p,[0.,0.,-1.])
        slab.append([x,z0,total(abs(d-(.55-z0))<.0002),len(d)])
    return dict(samples=len(t),wood_first=total(wood),wood_at_mid_plane=total(wood&(abs(t-1.48)<.00018)),
        lamps=anchors,lintel_upper_tests=yp.size,lintel_top=total(abs(b+high.ravel()-4.67)<.0002),steps=slab)
def run(old,new,output):
    q={}
    for k,count in [('GreenHall',1184),('KellyHall',752)]:
        b=levels(old,k);a=levels(new,k)
        bad=incidence(b[1][0].p,b[1][0].t)[0];idx=np.unique(bad)
        rev,same=orientation(b[1][0],b[0][0],idx)
        ix=idx[rev==4]
        assert len(ix)==count
        ref=b[1][0].tri[ix];m=a[1][0]
        err,take=cKDTree(m.tri.mean(1)).query(ref.mean(1))
        assert len(np.unique(take))==count and err.max()<.00012
        flipped=ref[:,::-1];expected=b[1][0].uv[ix,::-1]
        assert np.max(abs(m.tri[take]-flipped))<.00012 and np.max(abs(m.uv[take]-expected))<.00001
        wrong,ok=orientation(m,a[0][0],take)
        assert not wrong.any() and (ok==4).all()
        bad_new=len(incidence(m.p,m.t)[0]);assert bad_new==0
        row=dict(bad_edge_pairs=[len(bad),bad_new],triangles=count,fully_matching_after=int((ok==4).sum()),
           same_position_and_uv=True,area_m2=round(float(m.area[take].sum()),5))
        if k=='GreenHall':
            row.update(gate_before=[gate(m)for m,_ in b],gate_after=[gate(m)for m,_ in a])
        q[k]=row
    save(output,q)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
