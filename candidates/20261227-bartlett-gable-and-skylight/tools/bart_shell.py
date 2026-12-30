"""Derive the distant Bartlett body from the measured sections."""
from bart_plan import *
from morningside_shell import record,cylinder
from collections import defaultdict
import sys
def south():
    # Preserve both of the recessed, closed portals and their original
    # thresholds at 18 and 45 mm.
    f=-39.428
    env=sh.box(-9.984,0.,9.984,6.46)
    holes=[(sh.Polygon([(-3.6576,.018),(3.6576,.018),(3.6576,3.46),(2.73,4.34),(0.,4.78),(-2.73,4.34),(-3.6576,3.46)]),-38.9708),
       (sh.box(-5.815,.045,-4.805,2.3),-39.168)]
    blocks=box(-9.984,9.984,f,-28.89,0.,6.46)
    a=[blocks[abs(normal(blocks)[:,1])<.9999]]
    for hole,depth in holes:
        env=sh.difference(env,hole)
        ring=np.asarray(sh.orient_polygons(hole).exterior.coords)[:-1]
        t=np.c_[ring[:,0],np.full(len(ring),f),ring[:,1]]
        a.extend([tri(hole,depth,True)[:,:,[0,2,1]],link(t,t+[0.,depth-f,0.])])
    a.append(tri(env,f,True)[:,:,[0,2,1]])
    return np.concatenate(a)
def light():
    pieces=[]
    z=lambda x:22.206-abs(x)*5.2/12.325
    # Three long channel sections. The central closing strip follows
    # the actual rib, including its width. The outer channels meet the
    # clay tiles. Crossbars are clipped where measured on the glass.
    for a,b in [(-1.575,-1.493),(-.0225,.0225),(1.493,1.575)]:
        c=-28.7;d=31.55
        A=[a,c,z(a)];B=[b,c,z(b)];C=[b,d,z(b)];D=[a,d,z(a)]
        pieces.append(panel(A,B,C,D))
        if abs(a)<.03:continue
        pieces.append(panel(D,A,[a,c,21.31],[a,d,21.31])[:,::-1])
        pieces.append(panel(B,C,[b,d,21.31],[b,c,21.31])[:,::-1])
    for a,b in [(-1.493,-.0225),(.0225,1.493)]:
        pieces.append(panel([a,-28.7,z(a)],[b,-28.7,z(b)],[b,31.55,z(b)],[a,31.55,z(a)]))
    for y,d in [(-28.7,1),(31.55,-1)]:
        outline=[(-1.575,z(-1.575)),(0.,22.206),(1.575,z(1.575))]
        p=np.array([[x,y,h] for x,h in outline]+[[x,y,h-.215]for x,h in outline[::-1]])
        pieces.append(p[[[0,5,4],[0,4,1],[1,4,3],[1,3,2]]][:,::d])
    return np.concatenate(pieces)
def buttress(y):
    # 630 mm projection at grade, seated at the 16.8 m eave.
    base=np.array([[12.192,y-.35,0.],[12.822,y-.35,0.],[12.822,y+.35,0.],[12.192,y+.35,0.]])
    s=np.vstack([base,base[[0,3]]+[0.,0.,16.8]])
    return s[[[0,3,1],[1,3,2],[0,1,4],[1,2,5],[1,5,4],[2,3,5]]]
def steps():
    # The splayed edges of the three lower treads are collinear in plan.
    # Merge their bottom edges without moving a single visible tread.
    t=stairs()
    mask=((np.abs(normal(t)[:,1])>.6)|(normal(t)[:,2]<-.6))&(np.abs(t[:,:,0]).min(1)>15.12)
    assert mask.sum()==44,mask.sum()
    r=tri(sh.Polygon([(15.125,0.),(15.965,0.),(15.965,.24),(15.685,.24),(15.685,.36),(15.405,.36),(15.405,.48),(15.125,.48)]),0.)[:,:,[0,2,1]]
    r[:,:,1]=-1.38-.075/.28*(r[:,:,0]-15.125)
    q=r[:,::-1].copy()
    q[:,:,1]=2.84-q[:,:,1]
    p=np.concatenate([r,q,panel([15.125,-1.38,0.],[15.125,4.22,0.],[15.965,4.445,0.],[15.965,-1.605,0.])])
    return np.concatenate([t[~mask],p,p[:,::-1]*[-1.,1.,1.]])
def build(root):
    model=defaultdict(list)
    def add(k,t):model[k].append(t)
    core=box(-12.192,12.192,-29.06,31.9,0.,16.8)
    add('walls',core[normal(core)[:,2]<.99])
    add('eave',north())
    # prism axis Y requires coordinates Z,X.
    w=prism([(16.8,-12.325),(16.8,12.325),(22.,0.)],1,-29.23,32.07)
    add('roof',w[normal(w)[:,2]>.05]);add('gable',w[normal(w)[:,1]<-.99])
    add('porch',south())
    for x,X,H in [(-10.514,-7.055,10.38),(7.055,10.514,10.45)]:add('annex',box(x,X,-39.958,-36.5,0.,H))
    cornice=box(-7.38,7.38,-39.553,-39.388,6.26,6.65)
    add('cornice',cornice[(normal(cornice)[:,1]<-.99)|(abs(normal(cornice)[:,2])>.99)])
    for s in [-1,1]:
        x,X=sorted([s*12.192,s*13.808])
        r=box(x,X,-2.68,5.52,0.,20.5)
        inner=normal(r)[:,0]*s<-.99
        r[inner,:,2]=np.maximum(r[inner,:,2],16.8)
        add('wing',r)
        a0,b0=sorted([14.081*s,13.989*s])
        surf=box(a0,b0,-1.585,4.425,.60,20.45)
        add('front',surf[normal(surf)[:,0]*s>.99])
        a,b=sorted([12.192*s,12.435*s])
        belt=box(a,b,-29.105,31.945,1.06,1.24)
        add('belt',belt[abs(normal(belt)[:,2])>.99])
        overlay=box(a,b,-29.105,31.945,.012,16.66)
        add('screen',overlay[normal(overlay)[:,0]*s>.99])
    for yy,Y,z,Z,s in [(-29.184,-29.14,10.81,16.8,-1.),(31.965,32.032,1.71,17.35,1.)]:
        r=box(-9.786,9.786,yy,Y,z,Z)
        add('end',r[normal(r)[:,1]*s>.99])
    for y in [-27.68,-22.23,-16.73,-11.23,-5.73,8.57,14.07,19.57,25.07,30.52]:
        t=buttress(y)
        add('pier',np.concatenate([t,t[:,::-1]*[-1.,1.,1.]]))
    for x,y in TOWERS:
        shaft=cylinder(x,y,1.68,0.,23.2,8)
        roof=shaft[normal(shaft)[:,2]>.99].copy()
        roof[:,:,:2]=[x,y]+(roof[:,:,:2]-[x,y])*1.85/1.68
        roof[:,:,2]=22.2
        add('seat',roof)
        add('octagon',shaft[abs(normal(shaft)[:,2])<.01])
        add('toe',shaft[normal(shaft)[:,2]<-.99])
    add('steps',steps())
    d=light()
    cross=(np.ptp(d[:,:,0],axis=1)>1.3)&(np.ptp(d[:,:,1],axis=1)>59)
    assert cross.sum()==4
    add('ridge',d[~cross])
    add('bars',d[cross])
    return {k:np.concatenate(v)for k,v in model.items()}
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    record(root,K,out,build(root),win=1)
