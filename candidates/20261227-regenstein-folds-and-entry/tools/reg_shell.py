"""Distant library in the same coordinates as the detailed stairs and glazing."""
from morningside_shell import *
from reg_plan import *
from reg_detail import recess
from collections import defaultdict
def fold(mid,o=.55):
    P,_,_,e=skin(mid.tri)
    # Canonical counterclockwise start at the southeast extension.
    r=int(np.argmin([np.linalg.norm(a-[43.0276,-57.8754])for a,b,n,H in e]))
    e=e[r:]+e[:r]
    assert len(e)==45
    A=np.stack([a for a,b,n,H in e]);N=np.stack([n for a,b,n,H in e])
    H=np.array([h for a,b,n,h in e])-.07
    # Merge depth only on the 950 mm flutes. Retain the true plane
    # of the curtain wall at the entrances and do not move any door.
    D=np.full(len(A),float(o));D[32:42]=-.012;D[26]=min(.30,o)
    def hits(i,j,a):
        return a+D[i]*N[i]+(D[j]*N[j] if not np.array_equal(N[i],N[j]) else 0.)
    M=np.array([hits(i,i-1,a)for i,a in enumerate(A)])
    B=sh.Polygon(M)
    assert B.is_valid and B.area>9000
    walls=[];risers=[];roof=[]
    for i,(a,b,n,h) in enumerate(e):
        x=M[i];y=M[(i+1)%len(M)]
        if i in [32,36,40]:
            l,r=DOORS[(i-32)//4]
            assert x[0]<l and y[0]>r and abs(x[1]+20.374)<.0005
            U=np.array([l,x[1]]);V=np.array([r,x[1]])
            walls.extend([quad(x,U,0.,H[i]),quad(U,V,0.,.84),quad(U,V,3.2,H[i]),quad(V,y,0.,H[i])])
        elif i==31:
            # Include the corner of the roof step in the adjacent
            # 30 m facade. Prevent a quantised T-junction on export.
            V=np.array([[*x,0.],[*y,0.],[*y,27.93],[*y,H[i]],[*x,H[i]]])
            walls.append(V[[[0,1,2],[0,2,4],[4,2,3]]])
        elif i in [2,43]:
            walls.extend([quad(x,y,0.,17.23),quad(x,y,17.23,H[i])])
        else:walls.append(quad(x,y,0.,H[i]))
    decks=[(25.73,list(range(23,29))),(27.93,[21,22,23,28,29,30]),
           (30.13,[18,19,20,21,30,31,32]),(27.93,[*range(2,19),*range(32,45)]),(17.23,[44,0,1,2])]
    area=0.
    for h,I in decks:
        g=sh.Polygon(M[I]);assert g.is_valid
        roof.append(tri(g,h));area+=g.area
    assert abs(area-B.area)<.0001
    for i,j,h,z in [(23,28,25.73,27.93),(21,30,27.93,30.13),(32,18,27.93,30.13),(44,2,17.23,27.93)]:
        risers.append(quad(M[i],M[j],h,z))
    return B,np.concatenate(roof),np.concatenate(walls),np.concatenate(risers),A,M,N,D
def windows(root,o=.55):
    w=fbx(root,K,1,'_Win')[1]
    mid=fbx(root,K,1)[1]
    *_,A,M,N,D=fold(mid,o)
    p=w.p.copy()
    hits=np.zeros(len(w.t),int)
    v=w.tri.mean(1)
    for i,(a,b,n) in enumerate(zip(A,np.roll(A,-1,axis=0),N)):
        ax=np.argmax(abs(n));h=1-ax
        sel=(w.n[:,:2]@n>.999)&(abs(v[:,ax]-a[ax])<.004)&(v[:,h]>min(a[h],b[h])-.0001)&(v[:,h]<max(a[h],b[h])+.0001)
        hits[sel]+=1
        ix=np.unique(w.t[sel])
        p[ix,:2]=w.p[ix,:2]+n*(D[i]+.012)
        # Compress only the last jamb, if moving the perpendicular fold
        # under an inside corner leaves part of a light without a back.
        l,r=sorted([M[i,h],M[(i+1)%len(M),h]])
        if len(ix):
            u=p[ix,h];left=max(0.,l+.003-u.min());right=max(0.,u.max()-(r-.003))
            length=u.max()-u.min()
            if i==32:
                z=u<9.3
                assert u[z].max()<=9.265
                u[z]=np.interp(u[z],[u[z].min(),u[z].max()],[u[z].min()+left,u[z].max()])
                left=0.
            a=min(1.8,length)
            p[ix,h]=u+left*np.clip((u.min()+a-u)/a,0,1)-right*np.clip((u-u.max()+a)/a,0,1)
    assert np.all(hits==1),np.where(hits!=1)
    assert np.min(np.linalg.norm(np.cross(p[w.t[:,1]]-p[w.t[:,0]],p[w.t[:,2]]-p[w.t[:,0]]),axis=1))>.00001
    return Mesh(p,w.t,w.uv)
def build(root,o=.55):
    mid=fbx(root,K,1)[1]
    footprint,roof,walls,risers,*_=fold(mid,o)
    parts=defaultdict(list)
    def add(name,q):parts[name].append(q)
    add('foot',tri(footprint.simplify(.0001),0.,False))
    add('roof',roof)
    add('wall',walls);add('rise',risers)
    for x,X,y,Y,z,Z in [(15.,23.,35.,45.,27.926,29.41),(28.5,35.5,33.,41.,27.926,29.11),
                         (-40.25,-37.75,8.9,11.1,25.726,26.48),(-18.25,-15.75,20.9,23.1,27.926,28.68),
                         (-4.25,-1.75,-.1,2.1,30.126,30.88),(19.75,22.25,46.9,49.1,27.926,28.68)]:
        add('vent',box(x,X,y,Y,z,Z,(False,True)))
    # Treads aligned independently to the exported six-step section.
    p=[[ -23.5575,0.],[-21.0375,0.],[-21.0375,.84]]
    for j in range(6,0,-1):
        y=-23.5575+.42*(j-1)
        p.append([y,j*.14])
        if j>1:p.append([y,(j-1)*.14])
    stairs=prism(p,0,14.6,22.6)
    add('steps',stairs[normal(stairs)[:,1]<.9999])
    walk=box(8.9,28.2,-21.0375,-20.358,0.,.84)
    add('landing',walk[normal(walk)[:,1]<.9999])
    # Keep all three original glazed openings with the actual
    # transom and mullion shapes. The reveal ends sit within the
    # threshold and head of the retained aperture.
    for x,X in DOORS:
        c=(x+X)/2.
        aperture=sh.box(x,-.0+.84,X,3.20)
        holes=[sh.box(x+.07,.865,c-.035,2.985),sh.box(c+.035,.865,X-.07,2.985),sh.box(x+.07,3.055,X-.07,3.13)]
        skin2=sh.difference(aperture,sh.union_all(holes))
        f=tri(skin2,20.4125)
        add('frame',f[:,:,[0,2,1]]*[1.,-1.,1.])
        head=box(x,X,-20.4125,-20.372,.84,3.2)
        add('frame',head[(normal(head)[:,2]>.99)|(abs(normal(head)[:,0])>.99)])
        for opening in holes:
            ring=np.array(sh.orient_polygons(opening,exterior_cw=False).exterior.coords)
            s=np.c_[ring[:-1,0],np.full(4,-20.4125),ring[:-1,1]]
            add('jamb',panels(s,s+[0.,.085,0.]))
    add('jamb',recess())
    def panelbox(x,X,y,Y,z,Z,n):
        t=box(x,X,y,Y,z,Z)
        return t[(normal(t)@n)>.99]
    add('room',panelbox(9.246,27.839,-15.6875,-15.58,.84,4.25,[0.,-1.,0.]))
    add('room',panelbox(9.246,27.839,-20.358,-15.6875,.76,.84,[0.,0.,1.]))
    add('room',panelbox(9.246,27.839,-20.358,-15.6875,4.25,4.35,[0.,0.,-1.]))
    add('room',panelbox(9.246,27.839,-20.358,-15.6875,4.25,4.35,[0.,0.,1.]))
    add('room',panelbox(9.246,27.839,-20.358,-15.6875,.76,.84,[0.,0.,-1.]))
    for z,Z in [(.76,.84),(4.25,4.35)]:
        add('room',panelbox(9.246,27.839,-20.358,-15.6875,z,Z,[0.,-1.,0.]))
    return {k:np.concatenate(v)for k,v in parts.items()}
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    model=build(root)
    record(root,K,out,model,win=None)
    w=windows(root)
    np.savez(out/'regwin.npz',p=w.p,t=w.t,uv=w.uv)
