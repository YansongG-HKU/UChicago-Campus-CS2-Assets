"""Reduce Harper to the surveyed local stations of the existing source asset."""
from rock_final import cub,hull,xy,prism,unite,extract
from hprofiles import by_group
from hanchors import *
from surface import topology
from building_parts import OrderedDict,oriented
from edge_class import impacts,classify
from support_scan import tags
from visibility import cover
def frame(t,g):
    units=by_group(g)
    # Snap sub-mm jitter while keeping the authored centre axis.
    def part(i):return t[units[i]].round(4)
    def bb(i):return bounds(part(i))
    def footprint(i):return sh.MultiPoint(part(i)[:,:,:2].reshape(-1,2)).convex_hull
    return part,bb,footprint
def post(x,g,mode=4):
    t,b,p=frame(x,g)
    groups=[]
    for i in [41400,41947,42494,43041,63400,63852,64304,64756]:
        lo,hi=b(i)
        l,h=b(i+418);c=(lo[:2]+hi[:2])*.5
        # Use the footprint of the shaft for the step; the pointed roof
        # has an overhanging base which is projected back to the shaft.
        if mode==8:verts=sh.get_coordinates(p(i))[:-1]
        else:
            w=np.sqrt(p(i).area)*.5
            verts=np.array(xy(*(c-w),*(c+w),0))[:,:2]
        upper=l[2]if i<60000 else h[2]
        a=np.c_[verts,np.full(len(verts),lo[2])]
        m=np.c_[verts,np.full(len(verts),upper)]
        if i<60000:
            tip=np.r_[c,h[2]]
            r=unite([hull(a,m),hull(m,tip)])
        else:r=hull(a,m)
        groups.append(extract(r))
    return np.vstack(groups)
def pins(x,g):
    t,b,p=frame(x,g)
    result=[]
    for i in (27818,33961,36934,36949,49818,55961,58934,58949):
        a,d=b(i);lo,hi=b(i+8)
        c=(a[:2]+d[:2])*.5
        ctr=(lo[:2]+hi[:2])*.5
        # Triangular base fitted to the source hexagon. Keep the two inwardmost
        # vertices on the parapet. The tip remains on the original axis.
        ax=1 if abs(c[1])>10 else 0
        facing=np.sign(c[ax]) if ax or abs(c[0])>30 else -np.sign(c[0])
        outward=np.eye(2)[ax]*facing;side=np.eye(2)[1-ax]
        axis=np.vstack([c+outward*.28,c-outward*.28+side*.215,c-outward*.28-side*.215])
        base=np.c_[axis,np.full(3,a[2])];top=np.c_[axis,np.full(3,d[2])]
        result.append(extract(unite([hull(base,top),hull(top,np.r_[ctr,hi[2]])])))
    return np.vstack(result)
def windows_far(y):
    v=y.copy();n=normal(v)
    for ax in (0,1):
        original=v[:,0,ax]
        for z in np.unique(original[abs(n[:,ax])>.99].round(4)):
            k=(abs(n[:,ax])>.99)&(abs(original-z)<.0001)
            plane=[{39.9888:39.9288,39.9838:39.9288,22.4112:22.4712},
                {12.4024:12.3444,12.3974:12.3444,9.71:9.65,9.705:9.65,12.935:12.875}][ax][abs(z)]
            v[k,:,ax]=np.sign(z)*plane+n[k,ax,None]*.018
    return v
def report(t,y):
    z=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1.e-5)
    m=soup(t);w=soup(y)
    print(len(t),z,'clusters',clusters(t,(.001,))[0]['above'],'contacts',classify(m,w))
    print({k:r['count']for k,r in test(m).items()if type(r)==dict and 'count'in r})
    q=(Wgrid(7)@y).reshape(-1,3)
    n=np.repeat(normal(y),q.shape[0]//len(y),axis=0)
    a,h,_=m.cast(q,-n);e,r,_=m.cast(q,n)
    print('standoff',len(q),np.percentile(h,[0,1,10,50,90,100]),'no',int((a<0).sum()),'blocking',int((r<.8).sum()))
    if (r<.8).any():print(desc(q[r<.8]))
    i,j,pts=impacts(w,m)
    if len(pts):print('window edge',pts[:6].round(5).tolist())
