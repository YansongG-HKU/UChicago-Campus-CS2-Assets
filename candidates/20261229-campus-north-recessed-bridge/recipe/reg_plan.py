"""Regenstein Library, in model metres. Recover the five original slabs from
the horizontal roof triangles. Split their edges at changes in height and
form a continuous return at all three south entrances. No site Z is inferred.
"""
import numpy as np, shapely as sh
from surface import normal,flat
from shell_parts import panels
K='Chicago/RegensteinLibrary'
DECK=(25.73,27.93,30.13,17.23)
DOORS=[(9.346,12.346),(16.306,20.206),(24.739,27.739)]
def uv(p):
    # Keep added backing walls in the existing lower-left stone region.
    n=normal(p)
    i=(abs(n[:,0])>abs(n[:,1])).astype(int)
    x=p[np.arange(len(i)),:,i]*np.where(i==1,n[:,0],-n[:,1])[:,None]
    v=p[:,:,2]
    r=abs(n[:,2])>.999
    x[r]=p[r,:,0];v=v.copy();v[r]=p[r,:,1]*np.sign(n[r,2,None])
    q=np.stack([x,v],2);size=np.ptp(q,axis=1,keepdims=True)
    return .011+.467*(q-q.min(1,keepdims=True))/np.maximum(size,.000001)
def plan(t):
    n=normal(t);z=t[:,:,2].mean(1);area=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)*.5
    result=[]
    for h in DECK:
        q=t[(n[:,2]>.99999)&(abs(z-h)<.0003)&(area>.1)]
        combined=sh.union_all(sh.polygons(q[:,:,:2].round(4)),grid_size=.0001)
        for p in sh.get_parts(combined):
            if p.area>10.:result.append((round(h+.07,2),p.simplify(.0002)))
    assert len(result)==5 and abs(sum(p.area for h,p in result)-9270)<2
    return result
def level(plan,x):
    r=[h for h,p in plan if sh.contains_xy(p,*x)]
    return max(r,default=0)
def tri(poly,h,positive=True):
    tr=sh.get_parts(sh.constrained_delaunay_triangles(poly))
    tr=sh.orient_polygons(tr,exterior_cw=not positive)
    q=sh.get_coordinates(tr).reshape(-1,4,2)[:,:3]
    return np.concatenate([q,np.full((*q.shape[:2],1),h)],axis=2)
def quad(a,b,h,H):
    return np.array([[*a,h],[*b,h],[*b,H],[*a,H]])[[[0,1,2],[0,2,3]]]
def skin(t,off=-.012):
    # The union is split at each stepped terrace, including straight runs
    # where the slope of the opposite roof changes. The three cut-outs
    # reproduce the measured 0.84 m landing and 3.20 m door heads.
    P=plan(t)
    area=sh.orient_polygons(sh.union_all([p for h,p in P],grid_size=.0001))
    assert area.geom_type=='Polygon'
    ring=np.asarray(area.exterior.coords)[:-1]
    N=np.roll(ring,-1,axis=0)-ring
    N=N[:,[1,0]]*[1,-1]
    N/=np.linalg.norm(N,axis=1)[:,None]
    assert np.max(np.minimum(abs(N[:,0]),abs(N[:,1])))<.0005
    N=N.round()
    d=N+np.roll(N,1,axis=0)
    d=np.clip(d,-1,1)
    body=[];edges=[];vertex=ring+d*off
    for j,(a,b,n) in enumerate(zip(ring,np.roll(ring,-1,axis=0),N)):
        H=level(P,(a+b)/2-.01*n);assert H>0.
        x=vertex[j];y=vertex[(j+1)%len(vertex)]
        edges.append((a,b,n,H))
        if abs(a[1]+20.386)<.001 and n[1]==-1:
            l,r=next((l,r)for l,r in DOORS if l>x[0] and r<y[0])
            A=np.array([l,x[1]]);B=np.array([r,x[1]])
            body.extend([quad(x,A,0.,H),quad(A,B,0.,.84),quad(A,B,3.2,H),quad(B,y,0.,H)])
        elif H==28. and abs(x[1]+43)<.001 and abs(n[0])>.9:
            body.extend([quad(x,y,0.,17.3),quad(x,y,17.3,H)])
        elif H==28. and abs(y[1]+43)<.001 and abs(n[0])>.9:
            body.extend([quad(x,y,0.,17.3),quad(x,y,17.3,H)])
        else:body.append(quad(x,y,0.,H))
    riser=[]
    # End walls above the neighboring decks. Start at the actual deck,
    # not 7 cm above it, and keep the upper eave in its original location.
    for i,(H,p) in enumerate(P):
        for h,q in P:
            if h>=H:continue
            g=sh.intersection(sh.boundary(p),sh.boundary(q))
            for edge in sh.get_parts(g):
                if edge.length<.01:continue
                a,b=np.array(edge.coords)[[0,-1]]
                n=(b-a)[[1,0]]*[1,-1];n=n/np.linalg.norm(n)
                if not sh.contains_xy(p,*((a+b)/2-.01*n)):a,b=b,a
                v=(b-a)/np.linalg.norm(b-a)
                # Terminate just within the adjacent return, clear of the
                # coincident vertical strip of the original folded wall.
                n=v[[1,0]]*[1,-1]
                riser.append(quad(a-v*.003-n*.006,b+v*.003-n*.006,h-.07,H))
    assert len(riser)==4,len(riser)
    return P,np.concatenate(body),np.concatenate(riser),edges
