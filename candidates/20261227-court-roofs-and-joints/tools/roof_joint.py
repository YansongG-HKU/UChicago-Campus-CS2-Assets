"""Use actual coping and aperture carriers for the four adjoining halls."""
import numpy as np
from window_match import data
from surface import normal
from scipy.spatial import cKDTree
from ida_join import tri4
def crest(model):
    F=model.blocks['gables'];stem=model.row['base']
    assert len(F)%3==0
    src,mid=[data(model.root/'cache',model.k,stem,l)[0] for l in [0,1]]
    base=cKDTree(src.p)
    fills=[];record=[]
    for i in range(0,len(F),3):
        part=F[i:i+3]
        face=part[0]
        n=normal(face[None])[0];ax=abs(n).argmax();Y=1-ax
        sg=np.sign(n[ax]);at=face[face[:,2].argmax()].copy()
        # Highest pair within the coping, just above the original masonry peak.
        sel=(abs(mid.p[:,Y]-at[Y])<.125)&(abs(mid.p[:,2]-at[2])<.191)&(abs(mid.p[:,ax]-at[ax])<.27)
        v=mid.p[sel];tip=v[np.argmax(v[:,2]+sg*v[:,ax]*.01)].copy()
        tip[Y]=at[Y]
        assert base.query(v[np.argmax(v[:,2]+sg*v[:,ax]*.01)])[0]<.00012
        mask=np.linalg.norm(part-at,axis=2)<.00012
        assert mask.sum()==3
        part[mask]=tip
        f=part[0];eaves=f[f[:,2]<f[:,2].min()+.1]
        rear=part[1:][np.linalg.norm(part[1:]-at,axis=2)>.4]
        rear=rear[abs(rear[:,ax]-f[f[:,2].argmin(),ax])>.5][0]
        close=np.array([*eaves,rear])
        if normal(close[None])[0,2]>0:close=close[::-1]
        fills.append(close)
        record.append([int(ax),int(sg),at.round(4).tolist(),tip.round(4).tolist()])
    model.blocks['eaves']=np.stack(fills)
    model.tips=record
def wing(model):
    # Trim only the contact with the main wall. The part above the wall
    # closes the east-facing end of the wing roof.
    v=model.take([99]);face=v[(normal(v)[:,0]>.999)][0]
    top=face[face[:,2].argmax()]
    assert abs(top[2]-24.3)<.00012
    u=face.copy()
    for i,p in enumerate(face):
        if p[2]<19.5:u[i]=p+(top-p)*(19.5-p[2])/(top[2]-p[2])
    return u[None]
def plane_bank(x,X,y,Y,z,Z):
    # A closed return using the two measured supporting planes.
    out=[]
    for p,sg in ((x,-1),(X,1)):
        out.extend(tri4([p,y,z],[p,Y,z],[p,Y,Z],[p,y,Z],[sg,0,0]))
    for p,sg in ((y,-1),(Y,1)):
        out.extend(tri4([x,p,z],[X,p,z],[X,p,Z],[x,p,Z],[0,sg,0]))
    for p,sg in ((z,-1),(Z,1)):
        out.extend(tri4([x,y,p],[X,y,p],[X,Y,p],[x,Y,p],[0,0,sg]))
    return np.array(out)
def green_seat(model):
    from rays import Mesh
    from window_match import measures
    b=model.blocks
    near,mid=[data(model.root/'cache',model.k,model.n,l)[1]for l in [0,1]]
    w=model.w
    sel=(w.tri[:,:,2].min(1)>18.2)&(w.tri[:,:,2].max(1)<21.)
    assert sel.sum()==28
    err,idx=cKDTree(near.uv.reshape(-1,6)).query(w.uv[sel].reshape(-1,6))
    dist,idx2=cKDTree(mid.uv.reshape(-1,6)).query(w.uv[sel].reshape(-1,6))
    assert err.max()<1.e-5 and dist.max()<1.e-5
    target=near.tri[idx]
    assert np.max(abs(target-mid.tri[idx2]))<.00015
    p=w.p.copy()
    p[w.t[sel].ravel()]=target.reshape(-1,3)
    model.w=Mesh(p,w.t,w.uv)
    model.shift.update(upper_moved=int(sel.sum()),after=measures(model.w,near))
    W=model.w.tri[sel]
    model.shift['max_shift']=float(np.linalg.norm(W-w.tri[sel],axis=2).max())
    assert abs(model.shift['max_shift']-.623)<.0002
    lamps=[];links=[]
    rows=np.unique(np.hstack([W.min(1),W.max(1)]).round(4),axis=0)
    assert len(rows)==14
    for x,y,z,X,Y,Z in rows:
        edge=-2. if x<0 else 11.5
        sg=np.sign(x-edge)
        a,b0=sorted([edge+.075*sg,x-.006*sg])
        L,H=y-.19,Y+.19
        if 9.<y<17.:
            if y<10.:lamps.append(plane_bank(a,b0,9.21,16.39,z-.24,Z+.20))
        else:
            lamps.append(plane_bank(a,b0,L,H,z-.24,Z+.20))
        # Retain each separate frame at higher levels. End the side returns
        # on the measured 0.58 m back edge, before the tenon enters the gable.
        left,right=sorted([edge+.075*sg,edge+.58*sg])
        box=plane_bank(left,right,L,H,z-.24,Z+.2)
        links.append(box[normal(box)[:,0]*sg<.99])
    model.attached=np.concatenate(links)
    b['high_lights']=np.concatenate(lamps)
    b['backing']=model.take([382,667,952,1237])
    # One seat, pitched cap and two crossed members on each of the four
    # small dormers. Retain the authored finial extents and the central light.
    lanterns=[]
    for i in [376,661,946,1231]:
        box=model.take([i]);src=model.take([i+31]);trim=model.take([i+36])
        outer=box[:,:,0].mean()<4.
        s=-1 if outer else 1
        front=(np.max(src[:,:,0]*s))*s
        rear=(np.min(src[:,:,0]*s))*s
        g=src[normal(src)[:,0]*s>.99][0]
        y,z=g[:,1].min(),g[:,2].min();Y=g[:,1].max()
        h=trim[:,:,2].max()
        assert abs(h-24.384)<.002
        tip=np.array([front,(y+Y)*.5,h])
        o=np.array([rear,tip[1],h])
        A=np.array([front,y,z]);B=np.array([front,Y,z])
        a=np.array([rear,y,z]);c=np.array([rear,Y,z])
        faces=[]
        f=np.array([A,B,tip]);faces.append(f if normal(f[None])[0,0]*s>0 else f[::-1])
        f=np.array([a,c,o]);faces.append(f if normal(f[None])[0,0]*s<0 else f[::-1])
        faces.extend(tri4(A,a,o,tip,[0,0,1]));faces.extend(tri4(B,c,o,tip,[0,0,1]))
        lanterns.extend([box,np.array(faces),model.take([i+48,i+54])])
    b['lanterns']=np.concatenate(lanterns)
    entry=b['entry']
    # First and second step originally occupied an identical strip 1 cm high.
    sel=(abs(entry[:,:,2]-.17)<.00015)&(abs(entry[:,:,0]+3.87)<.26)
    entry[sel,2]=.18
    # The north-facing isolated strip belongs to the Beecher setback.
    v=b['masonry'];a=(v[:,:,0].min(1)<-2.01)&(abs(v[:,:,1]-32.9).max(1)<.0002)&(normal(v)[:,1]<-.99)
    assert a.sum()==2
    b['masonry']=v[~a]
