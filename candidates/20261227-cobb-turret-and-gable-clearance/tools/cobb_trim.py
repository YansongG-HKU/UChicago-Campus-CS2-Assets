"""Fix returns using original apertures, not enlarged room charts."""
from cobb_plan import *
def corners(m,p,sel):
    # The flat outer windows on each shaft sit 26.5 mm behind the
    # wing ends. Open just their two measured lower lights in that wall.
    R=[];Q=[];mask=0
    for i in [66,349]:
        g=m.group(i);assert len(g)==434
        for h in g:
            t=p[h]
            if np.ptp(t[:,1])>.00001 or np.max(abs(t[:,0]))<14.23 or t[:,2].min()>15.36 or t[:,2].max()<7.89:continue
            y=t[:,1].mean()
            if min(abs(abs(y)-11.),abs(abs(y)-30.))>.0001:continue
            out=normal(t[None])[0]
            s=np.sign(t[:,0].mean())
            X=14.65*s
            tri=t[:,[0,2]]
            face=sh.Polygon(tri)
            assert face.area>1.e-8
            poly=face
            for z in [7.9,13.]:
                poly=poly.difference(sh.box(X-.415,z,X+.415,z+2.35))
            if abs(face.area-poly.area)<.000001:continue
            sel[h]=True
            # Keep source UV interpolation and orientation per triangle.
            q=polygon(poly,y,out[1]<0.)
            u=np.linalg.solve(np.c_[tri,np.ones(3)],m.q[h])
            J=np.c_[q[:,:,:2].reshape(-1,2),np.ones(len(q)*3)]@u
            Q.append(J.reshape(-1,3,2));R.append(q[:,:,[0,2,1]])
            mask+=face.area-poly.area
    return np.concatenate(R),np.concatenate(Q),mask
def axes(W):
    centers=[];frames=[]
    for i,r in W.groups.items():
        if len(r)!=2:continue
        t=W.tri[r]
        n=normal(t)[0]
        T=np.stack([n,np.cross([0.,0.,1.],n),[0.,0.,1.]])
        a,b=t.min((0,1)),t.max((0,1))
        centers.append((a+b)*.5)
        frames.append((T,i,t))
    return np.stack(centers),frames
def finish(m,p,w,sel):
    A,F=axes(w);tree=cKDTree(A[:,:2])
    count=Counter()
    for i,g in m.groups.items():
        if i>=len(p)or sel[g].any():continue
        t=p[g];H=t.max((0,1));L=t.min((0,1));V=H-L
        if len(g)==28 and abs(V[1]-19.12)<.001 and min(abs(H[0]),abs(L[0]))>14.98 and max(abs(H[1]),abs(L[1]))>30.05:
            # End courses are continuous. Terminate side courses against
            # the back of the return, eliminating top and soffit z-fights.
            y=t[:,:,1];y[abs(y)>30.05]=np.sign(y[abs(y)>30.05])*29.89
            p[g]=t;count['returns']+=1
            continue
        sill=len(g)==12 and abs(V[2]-.25)<.0001
        frame=len(g)==36 and min(V[:2])<.198 and min(V[:2])>.187
        if not (frame or sill):continue
        q=(H+L)*.5
        pairs=[]
        for a in tree.query_ball_point(q[:2],.52):
            T,index,pane=F[a]
            v=pane@T.T;lo=v.min((0,1));hi=v.max((0,1))
            t1=t@T.T;u=t1.min((0,1));b=t1.max((0,1))
            error=abs(u[1]-lo[1]+(.16 if sill else .095))+abs(u[2]-lo[2]+(.255 if sill else 0.))
            error+=abs(b[1]-hi[1]-(.16 if sill else .095))
            if error<.001:pairs.append((a,lo,hi))
        if not pairs:continue
        assert len(pairs)==1,(i,pairs)
        a,lo,hi=pairs[0]
        T,index,pane=F[a];n=T[0]
        v=t@T.T
        # Stop just within the actual supporting wall. At corner shafts
        # this is the flat outer face and not the crossed wing behind it.
        center=A[a]
        z=center[2];x,y=center[:2]
        if index<60:d=lo[0]-.045
        elif index<316:d=lo[0]-.018
        elif abs(y)>29.:d=30.
        elif abs(x)<11.3:d=11.
        else:d=15.
        if index==448:d=15.
        b=v[:,:,0].min();e=v[:,:,0]
        # Retain the cut-stone middle and front vertices without moving
        # the clear opening. Extend only the rear apex to its seat.
        rear=e<b+.0001
        assert d<b
        if 16<=index<24 or 40<=index<48:
            # The lower border runs beneath a second window. Pin this
            # face from the sides only, clear of both light openings.
            if abs(abs(x)-11.575)<.01:continue
        e[rear]=d-.004
        if not sill:
            h=v[:,:,1];z=v[:,:,2]
            h[rear]+=.088*np.sign(h[rear]-(lo[1]+hi[1])*.5)
            z[rear&(z>hi[2]-.002)]+=.088
        p[g]=v@T
        count['sill' if sill else 'frame']+=1
    return count

def surround():
    # Following the actual moulding at the outer edge, carry the great
    # arch to the facade without passing through the window.
    t=[]
    for s in [-1.,1.]:
        u=s*2.575
        t.append(box(14.996,15.55,u-.024,u+.024,10.02,16.99))
    for u in [-2.,-1.,0.,1.,2.]:
        for s in [-1.,1.]:
            a=u+s*.42
            t.append(box(15.217,15.463,a-.026,a+.026,8.108,8.245))
    for u in [-1.67,0.,1.67]:
        for z,Z in [(14.785,15.109),(16.291,16.646)]:
            t.append(box(15.488,15.553,u-.024,u+.024,z,Z))
    for s in [-1.,1.]:
        for y in [-8.1,8.1]:
            for direction in [-1.,1.]:
                x,X=sorted([11.519*s,11.75*s])
                for dy,z,Z in [(1.81,18.08,18.48),(1.81,19.42,20.84)]:
                    h=y+direction*dy
                    t.append(box(x,X,h-.019,h+.019,z,Z))
                x,X=sorted([11.636*s,11.768*s])
                h=y+direction*.628
                t.append(box(x,X,h-.025,h+.025,20.312,20.586))
    return t
def rose(p,m,sel,l):
    # Three sets of nine thin rosettes have a clear gap to the stone
    # bands. Recess their backs 12 mm into the bands.
    t=[];stats=Counter()
    if l:return t,stats
    for i,g in m.groups.items():
        if i>=len(p)or sel[g].any():continue
        v=p[g];L=v.min((0,1));H=v.max((0,1));x,y,z=(L+H)*.5
        if len(g)==384 and L[0]>15.89 and L[0]<15.91:
            p[g,:,0]-=.060
            stats['rosette']+=1
        if len(g)==12 and 10.17<L[2]<10.19 and 12.58<H[2]<12.60 and 15.38<x<15.44:
            # The six fine verticals missed the lower crossmember.
            p[g,:,2]=np.where(v[:,:,2]<10.2,10.054,v[:,:,2])
            p[g,:,0]+=.083
            stats['vertical']+=1
    t.append(box(15.578,15.666,-.02,.02,18.291,18.943))
    return t,stats
def seats(W):
    # The top corners of the lower gable lights project past the rakes.
    # Return them to the nearest solid plane, preserving the two lights'
    # outer contour and the depth of the visible stone moulding.
    t=[]
    for i,g in W.groups.items():
        q=W.tri[g]
        if i>=60 or not (abs(q[:,:,2].max()-21.1)<.001 or abs(q[:,:,2].max()-28.9)<.001):continue
        n=normal(q)[0]
        C=np.stack([n,np.cross([0.,0.,1.],n),[0.,0.,1.]])
        a,D,z=(q@C.T).min((0,1));b,H,Z=(q@C.T).max((0,1))
        t.append(box(a-.071,a-.018,D-.006,H+.006,z-.006,Z+.006)@C)
    assert len(t)==18
    return np.concatenate(t)

def relief(m,p,sel):
    count=Counter()
    R=[]
    for i,g in m.groups.items():
        if i>=len(p) or sel[g].any():continue
        t=p[g];a=t.min((0,1));b=t.max((0,1));x,y,z=(a+b)*.5
        if len(g)==20 and abs(x-15.15)<.002 and abs(y)<.001 and z>7. and z<20.:
            assert abs(b[1]-5.06)<.0001
            for u in [-3.86,3.86]:
                R.append(box(14.99,15.31,u-1.2,u+1.2,a[2],b[2]))
            sel[g]=True;count['band']+=1
        if len(g)==12 and abs(abs(y)-30.)<.001 and abs(abs(x)-14.7)<.01 and b[2]-a[2]<.051 and 7.87<z<20.45:
            if min(abs(z-h)for h in [9.075,14.175,19.175])<1.19:
                # Remove the short corner masonry strips buried behind
                # the turret fenestration. Retain all other stones.
                sel[g]=True;count['stone']+=1
        if len(g)==434:
            w=t[:,:,2]
            lower=(abs(w-2.15)<.001)&(abs(t[:,:,1])>29.66)&(abs(t[:,:,0])<11.78)
            w[lower]-=.05;p[g]=t
    return R,count
