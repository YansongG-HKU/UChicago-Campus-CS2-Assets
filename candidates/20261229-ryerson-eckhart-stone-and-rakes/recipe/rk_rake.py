"""Close overhanging rakes without moving the high lights or feet."""
from geo import *
def rake(t,i,amount=.195,taper=False):
    q=t[i]
    n=normal(q[None])[0]
    hi=np.argmax(q[:,2]);tip=q[hi].copy();heel=q[np.argsort(q[:,2])[:2]].copy()
    assert abs(n[2])<1.e-7
    # Extend the roof out to the measured outer edge of the rake.
    # Keep wall, coped lights, ridge height and roof pitch fixed.
    face=normal(t)
    points=[tip] if taper else [tip,*heel]
    for x in points:
        hit=(abs(t-x).max(2)<.00002)&(face[:,2,None]>.37)
        assert hit.sum()>0
        t[hit]+=amount*n
    q[hi,2]-=.08
    result=[]
    for e in heel:
        A=q[hi];B=e;C=tip+n*amount;D=e+n*amount
        if not taper:result.append([A,B,D])
        result.append([A,B if taper else D,C])
    s=np.asarray(result)
    mask=normal(s)[:,2]>0
    s[mask]=s[mask,::-1]
    assert (normal(s)[:,2]<0).all() and (np.sum(face*normal(t),axis=1)>.998).all()
    return s
def overhang(k,t,R,omit):
    if k==R:
        return np.vstack([rake(t,i,taper=i in (6,14))for i in (20,31,6,14)])
    # Keep front faces, both corners and setback at 6 m of each buttress.
    # Taper the top return to the existing 16 m eave on the concealed side.
    for i in (421,435,449,463,477):
        count=8 if i==477 else 12
        j=t[i:i+count]
        u=(abs(j[:,:,1]+18.25)<.0001)&(abs(j[:,:,2]-17.4)<.0001)
        assert u.sum()>0
        j[u,2]=16.
        omit.update([i+count,i+count+1])
    # The moulding crosses the open court only. Both ends enter the side
    # wings at full depth, below the 16 m eave at the wing junction.
    X,Y=-9.05,11.35
    a,b,c=[np.array([[X,y,z],[Y,y,z]])for y,z in [(-4.25008,15.95),(-4.03,15.85),(-4.25008,15.75)]]
    f=np.array([[a[0],b[0],b[1]],[a[0],b[1],a[1]],[b[0],c[0],c[1]],[b[0],c[1],b[1]]])
    f=f[:,::-1] if normal(f)[0,2]<0 else f
    assert (normal(f)[:,1]>.1).all()
    # The base of each of the three front gables is 30 mm ahead
    # of the main facade. Extend the leading roof edge to meet them,
    # including both end triangles. Close the ledge underneath.
    g=np.array([5,7,8,58])
    m=t[g].copy()
    front=(abs(m[:,:,1]+18.25)<.00001)&(abs(m[:,:,2]-16.)<.00001)
    assert front.sum()==5
    m[front,1]=-18.28
    t[g]=m
    ledge=np.array([[-20.85,-18.28,16.],[23.15,-18.28,16.],[23.15,-18.25,16.],[-20.85,-18.25,16.]])
    return np.vstack([f,rake(t,14,taper=True),rake(t,21,taper=True),ledge[[[0,3,2],[0,2,1]]]])
