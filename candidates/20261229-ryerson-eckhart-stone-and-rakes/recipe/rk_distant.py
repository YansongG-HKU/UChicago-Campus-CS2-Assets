"""Compact distant underside, preserving entrances, stepped buttresses, columns and top masonry."""
from rk_bottom import outline,ground,R,E,both,floor,sh
from rk_ties import classify,test,clusters,soup
from geo import *
from building_parts import OrderedDict,solid,box,oriented,store,planar
def platen(d,k):
    # Separate rectangles at T junctions. Only their boundaries may
    # touch. Compare the exact area union to the level-one survey.
    poly=outline(d,k)
    bases=[]
    if k==R:
        for x,X,y,Y in [(-27.,-15.,-20.734,3.266),(15.,27.,-20.734,3.266),
                (-15.,-4.8,-17.234,-.234),(4.8,15.,-17.234,-.234),
                (-4.8,4.8,-20.734,3.266),(-9.144,9.144,3.266,21.554),
                (-2.30,2.30,-23.784,-20.734)]:
            bases.append(sh.box(x,y,X,Y))
    else:
        for x,X,y,Y in [(-20.85,23.15,-18.25,-4.25),(-20.85,-8.85,-4.25,15.75),
                (11.15,23.15,-4.25,19.75),(23.15,24.65,-7.75,-.75),
                (-24.85,-20.85,-9.575,-8.925),(-24.85,-20.85,-5.575,-4.925)]:
            bases.append(sh.box(x,y,X,Y))
        for x in [-19.85,-8.85,2.15,11.15]:
            bases.append(sh.box(x-.325,-19.15,x+.325,-18.25))
        for x in [-8.85,-3.85,1.15,6.15,11.15]:
            bases.append(sh.box(max(-8.85,x-.35),-3.65,min(11.15,x+.35),-2.65))
    other=sh.difference(poly,sh.union_all(bases,grid_size=.0001),grid_size=.0001).simplify(.00011)
    assert .1<other.area<12.
    plates=np.vstack([floor(p)for p in bases+[other]])
    proj=sh.polygons(plates[:,:,:2]);shape=sh.union_all(proj)
    assert abs(sh.area(proj).sum()-shape.area)<.000004 and (shape^poly).area<.00004
    return plates
def detailing(t,side,axis):
    # The face of the horizontal arm and the full span of its vertical
    # projection remain. On Eckhart use the wide base of each triangle
    # toward the gable, to retain the overlap at the ridge.
    lo,hi=bounds(t);c=(lo+hi)*.5
    if axis==0:
        assert abs(hi[0]-lo[0]-.72)<.00001
        y=c[1]+side*.08
        shape=[(y,lo[2]),(y,hi[2]),(c[1]-side*.08,c[2])]
    else:
        assert axis==2 and abs(hi[0]-lo[0]-.20)<.00001
        shape=[(lo[0],hi[1]),(hi[0],hi[1]),(c[0],lo[1])]
    return solid(shape,lo[axis],hi[axis],axis)
def generate(d,k):
    a=asset(d,k,2);t=a.tri.copy();n=normal(t)
    omit=set(ground(a)[0])
    layers=OrderedDict()
    layers['foot']=platen(d,k)
    sections=[]
    def take(items):
        f=a.group(*items)
        assert not omit.intersection(f)
        omit.update(f)
        return t[f].copy()
    from rk_rake import overhang
    layers['rakes']=overhang(k,t,R,omit)
    if k==R:
        for g in (406,430,454,478):
            sections.append(detailing(take([g]),1 if g in [430,478]else -1,0))
        # Keep each full square foot even at the back. The inward top of
        # the rear posts tapers to one vertex, retaining the outer profile.
        for g in (394,418,442,466):
            post=take([g]);lo,hi=bounds(post);c=(lo+hi)/2
            x,y,z=lo;X,Y,Z=hi
            points=np.array([[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,Y,Z],[X,Y,Z],[c[0],y,Z]])
            if g in (394,442):points[:,1]=y+Y-points[:,1]
            q=np.array([[0,1,2],[0,2,3],[2,3,4],[2,4,5],[3,0,6],[3,6,4],[0,6,1],[1,6,5],[1,5,2],[4,5,6]])
            sections.append(oriented(points[q],c))
        door=take([39]);lo,hi=bounds(door)
        assert np.max(abs(np.r_[lo,hi]-[-1.5,-20.758,.93,1.5,-20.758,4.45]))<.00003
        sides=box(lo,hi+[0.,.02408,0.]);norms=normal(sides)
        sides=sides[(abs(norms[:,1])<.01)&(norms[:,2]>-.99)]
        # Project the door onto the wall instead of holding a floating card.
        # Two pyramid eaves were 200 mm clear of the four-sided shafts.
        # Bring the top rim to the measured outer edge, leave the bottom
        # contact and both original caps at their old stations.
        for g in (72,81):
            cup=take([g]);lid=take([g+5])
            low,high=bounds(cup)
            z=high[2]
            cap=np.unique(lid[abs(lid[:,:,2]-z)<.0001],axis=0)
            assert len(cap)==4
            on=abs(cup[:,:,2]-z)<.0001
            distance=np.linalg.norm(cup[on,None,:]-cap,axis=2)
            assert np.max(abs(distance.min(1)-.2))<.0001
            cup[on]=cap[distance.argmin(1)]
            sections.extend([cup,lid])
    else:
        for g in (349,373,397):
            sections.extend([detailing(take([g]),-1,2),detailing(take([g+12]),-1,0)])
        door=take([1])
        lo,hi=bounds(door)
        assert np.max(abs(np.r_[lo,hi]-[-6.65,-18.274,.35,-3.05,-18.274,4.85]))<.00002
        # Carry the oak door on the large front wall by UV, in its actual
        # X/Z opening. Use the recovered faces for the measured stone sill.
        step=box([-6.885,-18.48,.11],[-2.815,-18.24992,.35])
        layers['threshold']=step[normal(step)[:,1]<.99]

        # The top of the four-sided rail and every corresponding merlon
        # bottom use a single datum before conversion to FBX.
        mask=abs(t[:,:,2]-24.80)<.00001
        t[mask,2]=24.80
    layers['ornament']=np.vstack(sections)
    remaining=np.setdiff1d(np.arange(len(t)),list(omit))
    base=t[remaining]
    z=base[:,:,2]
    keys=np.full(len(base),'wall',dtype='U16')
    keys[(abs(n[remaining,2])>.25)&(z.min(1)>10)]='roof'
    keys[z.min(1)>23.85]='lantern'
    if k==R:
        keys[np.isin(remaining,a.group(39))]='portal'
        keys[np.isin(remaining,a.group(314))]='stairs'
        keys[np.isin(remaining,a.group(43,53))]='turret'
        keys[np.isin(remaining,a.group(364,374,384,490))]='balcony'
    if k==E:
        keys[np.isin(remaining,a.group(42))]='bridge'
        keys[np.isin(remaining,a.group(421,435,449,463,477,487))]='balcony'
    for name in sorted(set(keys.tolist())):layers[name]=base[keys==name]
    u=np.vstack(list(layers.values()));m=soup(u)
    print(k,len(t),len(u),{p:len(q)for p,q in layers.items()},flush=True)
    print('same',test(m)['same']['count'],'support',clusters(u,(.001,))[0]['above'],'edge',classify(m,readmesh(d,k,2,'_Win')),flush=True)
    return layers
if __name__=='__main__':
 for k in both:generate(P(sys.argv[1]),k)
