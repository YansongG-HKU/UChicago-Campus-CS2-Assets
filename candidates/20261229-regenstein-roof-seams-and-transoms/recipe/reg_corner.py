"""Reconcile the two axes at the outside of the curtain wall."""
from reg_fit import *
def groove(a,t):
    bars=Counter()
    parts=[]
    for k,I in a.groups.items():
        if len(I)!=12:continue
        v=t[I];low=v.min((0,1));high=v.max((0,1));size=high-low
        if abs(min(size[:2])-.009)>.0001:continue
        height=round(float(size[2]),3)
        if height not in (.081,.085):continue
        # Complete the exact box from a single station per coordinate.
        z0,z1=low[2],high[2]
        if height==.081 and abs(z0-.422)<.0002:z0-=.04;z1-=.04;bars['align']+=1
        if abs(low[1]+19.6034)<.0001 and height==.085 and .5<z0<23.:
            z0+=.001;z1-=.001;bars['end_clearance']+=1
        if height==.081 and abs(low[0]+31.56737)<.0001 and abs(high[1]+50.54104)<.0001:
            high[1]-=.001;bars['glass_clearance']+=1
        if abs(low[1]+19.6034)<.0001 and abs(low[0]-28.78852)<.0001:
            low[0]+=.001;bars['glass_clearance']+=1
        low[2]=round(float(z0),4);high[2]=round(float(z1),4)
        v=np.where(v<v.mean((0,1)),low,high)
        assert np.all((normal(v)*normal(t[I])).sum(1)>.99999)
        t[I]=v;parts.extend(I);bars['closed']+=1
    assert bars['closed']==262 and bars['align']>0
    return parts,dict(bars)
def corners(a,t,shapes):
    # Return spandrel shelves to the continuous backing at convex corners.
    n=normal(t);height=np.ptp(t[:,:,2],axis=1)
    fronts=np.flatnonzero(((abs(height-.38)<.0001)|(abs(height-.11)<.0001))&
      (t[:,:,2].min(1)>.1)&(t[:,:,2].max(1)<26.)&(abs(n[:,:2]).max(1)>.999999))
    ring=sh.orient_polygons(sh.union_all([p for h,p in plan(t)],grid_size=.0001))
    v=np.asarray(ring.exterior.coords)[:-1]
    u=np.roll(v,-1,axis=0)-v
    turn=u[:,1]*np.roll(u[:,0],1)-u[:,0]*np.roll(u[:,1],1)
    fixed=v[turn>.0005]
    from scipy.spatial import cKDTree
    dist=cKDTree(fixed).query(t[fronts,:,:2])[0].min(1)
    m=0
    for i in fronts[dist<.00016]:
        ax=np.argmax(abs(n[i]))
        proj=t[i,:,:2]
        s=t[i,:,2]
        if np.ptp(proj[:,ax])>.00005:continue
        up=height[i]>.2
        z=s.max() if up else s.min()
        if np.sum(abs(s-z)<.0001)!=2:continue
        face=proj[abs(s-z)<.0001]
        allp=np.vstack([face,face-n[i,:2]*.014])
        x,y=allp.min(0);X,Y=allp.max(0)
        if min(X-x,Y-y)<.001:continue
        shapes[round(float(z),4)][up].append(sh.box(x,y,X,Y));m+=1
    return m
