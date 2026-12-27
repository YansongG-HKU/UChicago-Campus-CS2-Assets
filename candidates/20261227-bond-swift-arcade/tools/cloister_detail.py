"""Retain the measured cloister footprint, settle tracery and separate masonry skins."""
from pathlib import Path
import numpy as np,sys
from review import j,save
from surface import Asset,normal,flat
from rays import Mesh
from plate_rays import inspect
from support_scan import tags
from collections import Counter
CLO='Chicago/BondSwiftCloister'
SW='Chicago/SwiftHall'
BC='Chicago/BondChapel'
X=-18.695
Y=-.855
def src(root,k,l):
    return Asset(root/'staged',root/'cache',k,j(root/'index.json')[k]['base'],l)
def finish(a,out,t,cut,stat,add=None):
    changed=np.max(abs(t-a.tri),axis=(1,2))>1.e-7
    sel=changed&~cut
    n=a.n.copy();rotate=sel&(np.linalg.norm(normal(a.tri)-normal(t),axis=1)>.000006)
    if rotate.any():n[rotate]=flat(t[rotate])
    P,U,N=t[sel],a.q[sel],n[sel]
    if add is not None:
        B,Q=add;P=np.r_[P,B];U=np.r_[U,Q];N=np.r_[N,flat(B)]
    stat['tilted']=int(rotate.sum())
    print(a.k,a.level,dict(stat),flush=True)
    r=a.write(out/'edits',np.flatnonzero(cut|changed),P,U,N,eps=.0000001)
    return dict(operations=dict(stat),mesh=r)
def cloister(root,out,l):
    a=src(root,CLO,l);t=a.tri.copy();cut=np.zeros(len(t),bool)
    stat=Counter()
    Z=t[:,:,2]
    for v,b,h in [('slab',0,.2),('roof',4.76,5.04)]:
        ends=(abs(Z-b)<.00004)|(abs(Z-h)<.00004)
        sel=ends.all(1)&((abs(Z-h)<.00004).any(1)|(np.ptp(t[:,:,0],axis=1)>7.6))
        assert sel.sum()==20
        q=t[sel]
        top=q[:,:,2]>b+.02
        dx=q[:,:,0]-X
        dy=q[:,:,1]-Y
        # The wall already includes its full 55 cm-wide ground sole.
        edge=np.where((~top)&(v=='slab'),.55,.006)
        q[:,:,0]-=np.sign(dx)*edge
        q[:,:,1]-=np.sign(dy)*(abs(dy)>7.61)*.006
        if v=='roof':
            # The chapel leaf is at -8.595 m behind the wall plane.
            # Reach 9 mm into that leaf without moving the measured wall sole.
            q[:,:,1]-=.135*(dy<-7.61)
        if v=='slab':
            q[:,:,1][~top]=t[sel,:,1][~top]
        stat[v]=int(sel.sum());t[sel]=q
    for i,g in sorted(a.groups.items()):
        p=a.tri[g];low=p.min((0,1));hi=p.max((0,1));w=hi-low
        x,y,z=low;dx,dy,dz=w
        if len(g)==72 and abs(w[1]-.42)<.00004 and abs(dz-4.77)<.00004:
            # Each of the three shafts rises to its own coping. Start
            # the next shaft at its actual seat, not the paralleled lower face.
            g=np.sort(g)
            for k in (2,4):
                ids=np.r_[g[6*k:6*k+6],g[36+6*k:42+6*k]]
                q=t[ids];u=q[:,:,2]
                assert abs(float(u.min())-[1.488,3.1155][k//2-1])<.00003
                u[abs(u-u.min())<.00005]+=.12
                t[ids]=q
            stat['buttresses']+=1
        if len(g)==(120 if l else 192) and abs(dx-.09)<.0001 and z>3.40 and z<3.50:
            # Translate the whole small ring to touch the existing axial bar.
            # No added bars or change to its apparent radius.
            yc=y+dy/2.
            centre=Y+3.048*round((yc-Y)/3.048)
            assert abs(abs(yc-centre)-.375)<.0001
            delta=.375-dy/2.-.05+.008
            t[g,:,1]-=np.sign(yc-centre)*delta
            stat['roses']+=1
        if l==0 and len(g)==16 and z>6.60 and hi[2]>6.77:
            # Keep the exact apex and lower only the attachment end of the sprig.
            q=t[g];q[:,:,2]-=(hi[2]-q[:,:,2])/dz*.066;t[g]=q
            stat['tips']+=1
    assert stat['tips']==(0 if l else 48) and stat['roses']==16 and stat['buttresses']==12
    return finish(a,out,t,cut,stat)
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'cloister.json',[cloister(root,out,l)for l in (0,1)])
