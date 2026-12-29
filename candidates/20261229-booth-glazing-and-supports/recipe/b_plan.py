from b_posts import *
from building_parts import planar
import shapely as sh

def plans(t,edges):
    # Extrude lower edge to a chamfer finishing at the 5.60 m masonry line.
    # Only change above the authored window opening.
    base=t[22:82:2,0,:2].copy()
    fields=defaultdict(dict)
    for i in edges:
        j=(i-22)//2
        u=base[(j+1)%len(base)]-base[j];u=u/np.linalg.norm(u)
        n=u[[1,0]]*[1,-1]
        for k in (j,(j+1)%len(base)):
            for h,r in enumerate(n):
                if r:fields[k][h]=r*.85
    rim=base.copy()
    for i,R in fields.items():
        for ax,s in R.items():rim[i,ax]+=s
    bb=sh.Polygon(rim)
    if not bb.is_valid:return
    layers=[]
    for j,(a,b,x,y)in enumerate(zip(base,np.roll(base,-1,axis=0),rim,np.roll(rim,-1,axis=0))):
        i=j*2+22
        if i in (32,52)and (j in fields or (j+1)%len(base)in fields):return
        if i in edges:
            z=2.154
            v=np.array([np.r_[a,0],np.r_[b,0],np.r_[b,z],np.r_[a,z],np.r_[y,5.6],np.r_[x,5.6]])
            layers.append(v[[[0,1,2],[2,3,0],[3,2,4],[4,5,3]]])
        elif j in fields or (j+1)%len(base)in fields:
            # A planar end wall has one corner at each transition.
            u=axis=int(np.argmax(abs(b-a)))
            assert abs(x[1-u]-a[1-u])<.0001 and abs(y[1-u]-a[1-u])<.0001
            v=[np.r_[a,0],np.r_[b,0]]
            if np.linalg.norm(b-y)>.0001:v.append(np.r_[b,2.154])
            v.extend([np.r_[y,5.6],np.r_[x,5.6]])
            if np.linalg.norm(x-a)>.0001:v.append(np.r_[a,2.154])
            poly=sh.Polygon(np.asarray(v)[:,[u,2]])
            if not poly.is_valid:return
            pieces=sh.get_parts(sh.constrained_delaunay_triangles(poly))
            w=np.array([sh.get_coordinates(p)[:3]for p in pieces])
            if u==0:w=w[:,:,::-1]
            layers.append(planar(w,a[1-u],1-u,int(round(normal(t[i:i+2])[0,1-u]))))
        else:
            u=t[i:i+2].copy()
            if i==52:u[u[:,:,2]>5.,2]=10.2
            layers.append(u)
    return bb,np.vstack(layers)
