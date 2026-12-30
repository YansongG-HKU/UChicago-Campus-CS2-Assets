"""Construct the distant chapel in local metres from the measured near/mid outlines. Keep all 38 window groups."""
from stpaul_base import *
from loft import panel,fill_ring,footprint_ring
from rays import Mesh,unit
from components import weld
from window_match import support
from math import pi,cos
def loop(path,closure=True):
    v=np.asarray(path)
    return np.roll(v,1,axis=0) if closure else v[:-1]
def trig(root,angle,z):
    return np.array([root*np.cos(angle),root*np.sin(angle),np.full_like(angle,z)]).T
def link(a,b,close=True):
    assert len(a)==len(b)
    return np.concatenate([panel([a[i-1],a[i],b[i],b[i-1]])for i in range(0 if close else 1,len(a))])
def prism(profile,axis,low,high,ends=(True,True)):
    v=sh.orient_polygons(sh.Polygon(profile));assert v.is_valid
    q=np.array(v.exterior.coords)[:-1]
    a,b=footprint_ring(q,low),footprint_ring(q,high)
    t=[link(a,b)]
    if ends[0]:t.append(fill_ring(a,False))
    if ends[1]:t.append(fill_ring(b,True))
    return np.roll(np.concatenate(t),axis-2,axis=2)
def box(x,X,y,Y,z,Z,ends=(True,True)):
    return prism([(x,y),(X,y),(X,Y),(x,Y)],2,z,Z,ends)
def spire(profile,z,r,phase=0):
    a=np.arange(4)*pi/2+phase
    A=trig(r,a,z)
    return A
def band(v,z,r,cy):
    a=np.arange(v)*2*pi/v
    return trig(r,a,z)+[0,cy,0]
def finish(a,tip,close=True):
    return np.array([[a[i-1],a[i],tip] for i in range(0 if close else 1,len(a))])
def weave(a,b):
    i=j=0;n=len(a);m=len(b);t=[]
    while i<n or j<m:
        if (2*i+1)*m<=(2*j+1)*n:
            t.append([a[i%n],a[(i+1)%n],b[j%m]])
            i+=1
        else:
            t.append([a[i%n],b[(j+1)%m],b[j%m]])
            j+=1
    return np.asarray(t)
def centre(profile=None):
    cy=-.95
    if profile is None:profile=[8.128,24.2,7.362,26.1,5.158,27.644]
    r0,z0,r1,z1,r2,z2=profile
    rings=[(16,19.355,7.575/cos(pi/16)),(16,23.26,7.575/cos(pi/16)),
           (16,z0,r0),(12,z1,r1),(8,z2,r2),(8,28.40,2.115),(8,28.874,1.87),(8,31.474,1.925)]
    a=[band(n,z,r,cy)for n,z,r in rings]
    t=[fill_ring(a[0],False)]+[weave(u,v)for u,v in zip(a,a[1:])]
    t.append(finish(a[-1],[0.,cy,33.065]))
    return np.concatenate(t)
def west_wing():
    # Main wall and current projecting pediment share an eave, with all three lower window faces retained.
    a=np.array([[-7.95,-16.25,0],[7.95,-16.25,0],[7.95,-16.25,15],[-7.95,-16.25,15]],float)
    b=a.copy();b[:,1]=-10.25
    u=a[2].copy();v=a[3].copy();u[1]=v[1]=-16.45
    p=np.array([0.,-16.45,18.75]);q=np.array([0.,-10.25,18.75])
    return np.concatenate([panel(a),panel(b)[...,::-1,:],
        panel([a[1],a[0],b[0],b[1]]),panel([a[2],a[1],b[1],b[2]]),
        panel([a[0],a[3],b[3],b[0]]),panel([u,v,a[3],a[2]]),
        np.array([[p,v,u],[q,b[2],b[3]]]),
        np.array([[p,u,a[2]],[p,a[2],b[2]],[p,b[2],q],
                  [p,q,b[3]],[p,b[3],a[3]],[p,a[3],v]])])
def apse(n=8):
    # Centre three lights on the tangents at 45, 90 and 135 degrees.
    delta=pi/14.
    axes=np.arange(1,4)*pi/4
    angles=np.r_[0.,np.c_[axes-delta,axes+delta].ravel(),pi]
    def ring(z,r):
        v=trig(r,angles,z)
        v[[0,-1],0]*=1.028
        return v+[0.,15.35,0.]
    r=5.943/cos(delta)
    a,b,c=ring(0,r),ring(13.12,r),ring(14.66,4.39)
    point=[0.,15.35,15.465]
    v=[fill_ring(a,False),link(a,b),link(b,c),finish(c,point)]
    return np.concatenate(v)
def build(root,post=True,walk=1,arms=2,segments=4,rail=1):
    base={}
    def put(label,*t):base[label]=np.concatenate(t)
    def wing(first,last,w,eave,ridge):
        return prism([(0,-w),(0,w),(eave,w),(ridge,0),(eave,-w)],1,first,last)
    put('nave',box(-9.25,9.25,-10.25,8.35,0.,19.36))
    put('west',west_wing())
    rear=wing(8.35,15.35,8.15,13.,16.85)
    edge=(rear[:,:,1]>15.34)&(rear[:,:,2]>12.)
    rear[:,:,1][edge]=15.75
    rear[:,:,2][edge]+=.167
    put('east',rear)
    vol=[(-6.85,0),(4.95,0),(4.95,15),(-.95,17.801),(-6.85,15)]
    if arms==2:
        put('arms',*[prism(vol,0,x,X)for x,X in [(-12.45,-9.25),(9.25,12.45)]])
    if arms==1:
        put('arms',prism(vol,0,-12.45,12.45))
    # Four existing 0.25 m risers and 0.45 m treads. The stair width is limited by the side piers.
    path=[(-16.25,0),(-23.45,0)]
    for i in range(4):path.append((-23.45+i*.45,.25*(i+1)));path.append((-23.45+(i+1)*.45 if i!=3 else -16.25,.25*(i+1)))
    put('stairs',prism(path,0,-7.65,7.65))
    put('piers',box(-9.05,-7.65,-21.65,-16.25,0.,8.15),box(7.65,9.05,-21.65,-16.25,0.,8.15))
    put('beam',box(-9.25,9.25,-21.85,-16.25,8.15,11.35 if not rail else 10.45))
    if rail:
        put('balustrade',box(-9.3,9.3,-22.05,-16.25,10.45,11.35))
    a=np.arange(segments)*2*pi/segments+pi/segments
    foot=(.29 if segments==4 else .34)/cos(pi/segments)
    put('columns',*[prism(np.c_[x+foot*np.cos(a),-20.95+foot*np.sin(a)],2,1.,8.2,(post,post)) for x in (-5.2,-1.75,1.75,5.2)])
    put('apse',apse())
    put('dome',centre())
    put('finial',box(-.17,.17,-1.12,-.78,32.81,35.30))
    if walk:
        put('paths',*[box(x,X,y,Y,0.,.12) for x,X in [(-15.60,-13.),(13.,15.60)]for y,Y in [(-17.,-8.),(7.,21.)]])
    return base
def generate(root,out,*options):
    model=build(root,*options)
    diag={};names=[]
    for k,v in model.items():
        idx=np.arange(v.size//3).reshape(-1,3)
        diag[k]=dict(start=len(names),triangles=len(v),topology=topology(v.reshape(-1,3),idx))
        names.extend([k]*len(v))
    xyz=np.concatenate(list(model.values()))
    p,t=weld(xyz.reshape(-1,3),np.arange(xyz.size//3).reshape(-1,3),1.e-6)
    shell=Mesh(p,t)
    win=fbx(root,K,1,'_Win')[1]
    record=dict(detail=diag,surface=support(win,shell),triangles=len(t),topology=topology(p,t))
    print(len(t),{k:len(v)for k,v in model.items()},record['topology'],record['surface'],flush=True)
    (out/K).parent.mkdir(exist_ok=True,parents=True)
    np.savez_compressed(out/(K+'.npz'),p=p,t=t,names=np.asarray(names))
    save(out/(K+'.json'),record)
if __name__=='__main__':generate(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
