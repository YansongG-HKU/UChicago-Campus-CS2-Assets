"""Recess both existing panes into the bridge rim; trim internal party walls on the far shell."""
from geo import *
from surface import normal,Asset,flat
from building_parts import soup,box,store
from collections import OrderedDict
from sharp_shell import sharp
K=key('CampusNorthResidential')
def raw(d,l,s=''):
    return Asset(d/'staged',d/'cache',K,j(d/'index.json')[K]['base'],l,s)
def sides(m):
    y=m.tri[200]
    Y=normal(y[None])[0];Y[2]=0.;Y/=np.linalg.norm(Y)
    z=np.array([0.,0.,1.])
    T=np.array([np.cross(Y,z),Y,z]).T
    c=m.tri[m.groups[55]].mean((0,1));c[2]=0.
    return c,T
def square(v):
    return np.asarray(v,'f8')[[[0,1,2],[2,3,0]]]
def rebridge(m,thick=2.20,epsilon=.012):
    O,T=sides(m)
    src=(m.tri[m.groups[55]]-O)@T
    h=np.max(abs(src[:,:,0]))
    assert abs(h-11.33441)<.00005
    # Clear all four edges of the window layer. Preserve all 16 vertical members per side.
    l=h-.05+epsilon
    A=4.400;B=7.800;lo=4.52990;hi=7.60+epsilon
    u,v=-h,h
    # End the top rail after the last mullion and before the return window.
    # This small recess keeps its 7.80 m head and original six corners.
    j=10.10
    shell=[]
    back=-2.12;front=-thick
    def q(a,b,c,d,ax,sign):
        t=square([a,b,c,d])
        if normal(t)[0,ax]*sign<0:t=t[:,::-1]
        assert (normal(t)[:,ax]*sign>.9999999).all()
        return t
    def xy(x,X,y,Y,z,sign):
        return q([x,y,z],[X,y,z],[X,Y,z],[x,Y,z],2,sign)
    def yz(x,y,Y,z,Z,sign):
        return q([x,y,z],[x,Y,z],[x,Y,Z],[x,y,Z],0,sign)
    def xz(x,X,y,z,Z,sign):
        return q([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],1,sign)
    # Fan the stepped roof about the concave vertex, including the backwall joint.
    # This avoids subpixel overlaps when long collinear edges are converted to fp32.
    top=np.array([[u,front,B],[j,front,B],[j,back,B],[v,back,B],[v,thick,B],[u,thick,B]])
    top=top[[[2,3,4],[2,4,5],[2,5,0],[2,0,1]]]
    assert (normal(top)[:,2]>.9999999).all()
    shell.extend([xy(u,v,front,thick,A,-1),top,
                  yz(u,front,thick,A,B,-1),yz(v,back,thick,A,B,1),yz(v,front,back,A,lo,1)])
    backing=[];rim=[];bars=[]
    for sign,glass in [(1.,61),(-1.,78)]:
        def plane(a,y,z,b,Z):
            return np.array([[a,y,z],[a,y,Z],[b,y,Z],[b,y,z]])
        def band(outer,inner):
            return np.vstack([square([outer[i],outer[(i+1)%4],inner[(i+1)%4],inner[i]]) for i in range(4)])
        def turn(x):return x if sign==1 else x[:,::-1]
        outer=plane(u,sign*thick,A,v,B)
        frame=plane(-l,sign*thick,lo,l,hi)
        back=plane(-l,sign*2.12,lo,l,hi)
        if sign==1:
            rim.extend([turn(band(outer,frame)),turn(band(frame,back))])
            backing.append(turn(square(back)))
        else:
            back=-2.12
            rim.extend([xz(u,v,front,A,lo,-1),xz(u,j,front,hi,B,-1),xz(u,-l,front,lo,hi,-1),
                       xy(-l,v,front,back,lo,1),xy(-l,j,front,back,hi,-1),
                       yz(-l,front,back,lo,hi,1),yz(j,front,back,hi,B,1),xz(j,v,back,hi,B,-1)])
            P0=[-l,back,lo];P1=[v,back,lo];P2=[v,back,hi]
            P3=[j,back,hi];P4=[-l,back,hi]
            backing.append(np.asarray([[P0,P1,P3],[P1,P2,P3],[P0,P3,P4]]))
        ids=m.group(*range(glass+1,glass+17));t=(m.tri[ids]-O)@T
        assert np.max(abs(t[:,:,1]-sign*2.2))<1.e-5
        t[:,:,1]=sign*thick
        t[:,:,2]=np.where(t[:,:,2]>6,hi,lo)
        bars.append(t)
    groups=OrderedDict((k,np.vstack(x)@T.T+O)for k,x in [('deck',shell),('rim',rim),('spandrel',backing),('frame',bars)])
    assert sum(map(len,groups.values()))==113
    return groups
def trim(m):
    t=m.tri.copy()
    keep=np.ones(len(t),bool)
    # The rear of this fascia lies 12 mm inside the opaque upper floor.
    keep[306:316]=False
    # The last two triangles form the exposed 12 mm bevel termination. Keep them.
    # Weld vertex locations only where every member of the cluster
    # differs by less than 18 micrometres. Prefer original wall vertices at C17.
    from scipy.spatial import cKDTree
    points=t.reshape(-1,3)
    close=cKDTree(points).query_ball_point(points,.000014)
    fixed=set([4,5,111,112])
    order=np.arange(len(points))
    vertical=np.abs(normal(t)[:,2])<.1
    for li in close:
        if len(li)<2:continue
        a=min(li,key=lambda a:(a//3 not in fixed,not vertical[a//3],a))
        order[li]=a
    assert np.max(np.linalg.norm(points[order]-points,axis=1))<.000018
    points[:]=points[order]
    # The west fin and wall are two halves of one planar roof edge.
    sel=np.abs(points[:,0]+.8334375)<.000004
    points[sel,0]=-.8334375
    # Follow both measured wall segments with two base triangles, keeping the
    # original first and last wall vertices and the assembly coordinates.
    a,b,c=t[0].copy()
    orig=t[4,0].copy();assert np.linalg.norm((b+c)*.5-orig)<.000015
    sole=np.asarray([[a,b,orig],[a,orig,c]])
    keep[0]=False
    # Base of rooftop machinery and the returns of the three exterior fins on closed walls.
    for g,j,n in [(234,2,-1),(446,0,1),(466,0,-1),(486,0,1)]:
        ids=m.groups[g];sel=ids[normal(t[ids])[:,j]*n>.99999]
        assert len(sel)==(4 if g in [446,466]else 2)
        keep[sel]=False
    # Keep the taller partition as backing for all existing room and window UVs.
    # The shared portion of the shorter bay points into the higher tower.
    for h,l in zip([18,19,20,21,22,23],[54,53,52,51,50,45]):
        hi=[h,h+127];lo=[l,l+(133 if l==45 else 139)]
        H=t[hi];L=t[lo]
        assert np.max(normal(H)@normal(L).T)<-.9999999
        assert np.max(abs((L-H[0,0])@normal(H)[0]))<.00005
        assert (L.min((0,1))>=H.min((0,1))-.00003).all()
        assert (L.max((0,1))<=H.max((0,1))+.00003).all()
        keep[lo]=False
    keep[m.group(55,61,78)]=False
    for g in [61,78]:
        keep[m.group(*range(g+1,g+17))]=False
    n=normal(t)
    p=keep & (t[:,:,2].max(1)<.0001)
    a=keep & (np.arange(len(t))>=246)&(np.arange(len(t))<326)
    b=keep & (np.arange(len(t))>=326)&~p
    r=keep & (n[:,2]>.995)&~(p|a|b)
    w=keep & ~(r|a|p|b)
    parts=OrderedDict(ground=np.vstack([t[p],sole]),roof=t[r],facade=t[w],coping=t[a],fins=t[b])
    # A change in the wall azimuth exposes half of the last fin rear. Its
    # lower-Y half meets the flat wing. The north half closes the return.
    assert t[490,0,1]<t[30,2,1]<t[490,1,1] and abs(t[490,0,0]-t[30,2,0])<.00001
    a=t[490].copy();a[0]=t[30,2];b=t[491].copy();b[0]=t[30,2];b[2]=t[30,1]
    parts['fins']=np.vstack([parts['fins'],[a,b]])
    return parts
def parts(d,*args):
    m=raw(d,2)
    result=trim(m)
    result.update(rebridge(m,*args))
    return result
