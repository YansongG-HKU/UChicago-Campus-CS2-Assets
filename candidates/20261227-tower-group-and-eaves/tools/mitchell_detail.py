"""Seats and arch clearance on the actual Mitchell Tower FBX. Group-frame metres."""
from pathlib import Path
import sys,numpy as np
from surface import Asset
from review import j,save
from rays import Mesh
from plate_rays import pairs
from collections import Counter
K="Chicago/MitchellTower"
C=np.array([17.7075,35.0])
def covered(m):
    # Keep the 70 cm deep return wherever its front 48 cm were drawn twice.
    p,i,k,A=pairs(m)
    ext=np.ptp(m.tri,axis=1);covered=np.zeros(len(m.t))
    for ax in [0,1]:
        for a,b in ((i,k),(k,i)):
            mask=(abs(ext[a,ax]-.48)<.0001)&(abs(ext[b,ax]-.70)<.0001)
            np.add.at(covered,a[mask],A[mask])
    take=(covered>0)&(abs(covered-m.area)<.00001*m.area)
    # The projected corners of each short return must match its longer companion.
    for ix in np.flatnonzero(take):
        r=m.tri[ix];axis=np.argmin(abs(ext[ix,:2]-.48))
        target=np.delete(r,axis,axis=1)
        others=np.r_[k[i==ix],i[k==ix]]
        t=m.tri[others]
        ids=others[(abs(ext[others,axis]-.70)<.0001)&((m.n[others]*m.n[ix]).sum(1)>.999999)]
        a=np.delete(m.tri[ids].reshape(-1,3),axis,axis=1)
        ok=(len(a)>0 and abs(target[:,None]-a[None]).max(-1).min(-1).max()<.00002 and
            r[:,axis].min()>=m.tri[ids,:,axis].min()-.00002 and r[:,axis].max()<=m.tri[ids,:,axis].max()+.00002)
        if not ok:take[ix]=False
    return take
def seat(a,root,xyz,stat):
    # Match body jamb ends to the real window perimeter, not other surfaces
    # such as doors at the same 48 cm depth. The _Win mesh stays in place.
    from anchor_faces import fbx
    from scipy.spatial import cKDTree
    w=fbx(root,a.k,a.level,'_Win')[1]
    d,i=cKDTree(w.tri.reshape(-1,3)).query(a.p)
    p=i[a.t]//3;select=d[a.t]<.00005
    assert np.all(abs((w.n[p]*normal(a.tri)[:,None,:]).sum(2)[select])<.0002)
    xyz[select]-=w.n[p[select]]*.008
    stat['jamb_vertices']=int((d<.00005).sum())
from surface import normal
def change(root,dest,level):
    a=Asset(root/'staged',root/'cache',K,'MitchellTower',level)
    m=Mesh(a.p,a.t)
    cut=covered(m);stat=Counter()
    stat['duplicated_return_triangles']=int(cut.sum())
    stat['duplicate_area_m2']=round(float(m.area[cut].sum()),5)
    xyz=m.tri.copy()
    for i,ids in sorted(a.groups.items()):
        p=m.tri[ids]
        lo=p.min((0,1));hi=p.max((0,1));c=(lo+hi)/2
        axis=int(abs(c[:2]-C).argmax());s=1 if c[axis]>C[axis]else -1
        z,Z=lo[2],hi[2];width=hi[axis]-lo[axis]
        def near(u,v):return abs(u-v)<.00008
        def zbase(h):
            q=xyz[ids];q[:,:,2][abs(q[:,:,2]-z)<.00009]=h;xyz[ids]=q
        if (len(p),round(z,3)) in [(12,0.),(28,4.),(20,21.976)] and (near(width,1.)or near(width,.72)or near(width,.47)) and near((lo[axis] if s>0 else hi[axis]),C[axis]+s*5):
            # Back planes of the eight side piers are entirely inside the wall
            # elevation. The shortened central piers have no backing below 18.768.
            behind=(abs(p[:,:,axis]-C[axis]-s*5).max(1)<.00006)&(m.n[ids,axis]*s<-.99999)
            assert behind.any()
            cut[ids[behind]]=True;stat['pier_back_faces']+=int(behind.sum())
        if len(p)==28 and near(z,34.) and near(Z,36.45):
            zbase(33.826);stat['pinnacle_stems']+=1
        elif len(p)==12 and near(z,37.66) and near(Z,38.34):
            zbase(37.637);stat['corner_merlons']+=1
        elif len(p)==216 and (near(width,.16 if level==0 else .18) or (level==0 and near(width,.10))):
            r=(p[:,:,axis]-C[axis])*s
            assert near(r.min(),(5.18 if near(width,.10) else 5.02) if level==0 else 5.01),(i,r.min())
            q=xyz[ids]
            q[:,:,axis]-=s*(.023 if level==0 else .013)
            xyz[ids]=q;stat['arch_frames']+=1
        elif (len(p)==12 and near(width,.24) and hi[1-axis]-lo[1-axis]>9.99):
            q=xyz[ids];r=(p[:,:,axis]-C[axis])*s
            assert near(r.min(),5.06)
            q[:,:,axis]-=s*.066;xyz[ids]=q;stat['belts']+=1
        elif len(p)==12 and near(z,33.755) and near(Z,33.885):
            q=xyz[ids];r=(p[:,:,axis]-C[axis])*s
            assert near(r.min(),5.165)
            q[:,:,axis]-=s*.021
            q[:,:,1-axis]-=np.sign(q[:,:,1-axis]-C[1-axis])*.009;xyz[ids]=q;stat['copings']+=1
        elif len(p)==144 and abs(z-16.9124)<.001:
            xyz[ids,:,axis]-=.042*s
            xyz[ids,:,2]-=.011
            stat['tracery_rings']+=1
        elif len(p)==144 and abs(z-1.113)<.0002:
            xyz[ids,:,axis]-=.187*s
            stat['door_rings']+=1
        elif len(p)==2 and near(Z-z,.13) and 21<z<28 and near(width,0):
            xyz[ids,:,axis]-=.007*s
            stat['louvres']+=1
        elif abs(c[1-axis]-C[1-axis])<.00008:
            # All elevations have a modeled mid-storey window. Three have a
            # paired door directly behind a full-height central buttress. Keep
            # the end piers intact and terminate the upper post in the belt.
            if len(p)==12 and ((near(z,0)and near(Z,4))or(near(z,4)and near(Z,4.14))):
                cut[ids]=True;stat['exterior_lower_blocks']+=1
            if len(p)==28 and near(z,4)and near(Z,21.976):
                take=p[:,:,2].max(1)>21.
                base=(p[:,:,2].max(1)<4.01)
                assert sum(take)==10 and sum(base)==2
                cut[ids[~(take|base)]]=True
                q=xyz[ids];q[:,:,2][q[:,:,2]<21.]=18.768;xyz[ids]=q
                stat['exterior_upper_returns']+=1
    assert stat['pinnacle_stems']==4 and stat['corner_merlons']==16 and stat['arch_frames']==(30 if level==0 else 15) and stat['exterior_upper_returns']==4,stat
    # Restore the analytic x=east/west, y=31.70 m grid boundary of a subdivided
    # return where roundoff created an overlap just over one mm².
    ids=(abs(abs(xyz[:,:,0]-17.7075)-5)<.00002)&(abs(xyz[:,:,1]-31.70)<.00002)&(xyz[:,:,2]>21.)
    xyz[:,:,1][ids]=31.700008
    seat(a,root,xyz,stat)
    changed=np.max(abs(xyz-a.tri),axis=(1,2))>1.e-7
    sub=changed&~cut
    print(level,stat,flush=True)
    report=a.write(dest/'edits',np.where(changed|cut)[0],xyz[sub],a.q[sub],a.n[sub],eps=1.e-7)
    return {**stat,**report}
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3])
    save(dest/'tower-detail.json',[change(root,dest,l)for l in (0,1)])
