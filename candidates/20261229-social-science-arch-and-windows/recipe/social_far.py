from social_panes import *
from soc_hood import add_lips
from building_parts import store,Bake,OrderedDict,check
from social_seat import cap
from visibility import cover
from components import topology
from window_match import support
def posted(a,idx):
    s=a.tri[a.group(idx)]
    return s.round(4)
def hip(a,i):
    q=posted(a,i)
    # The continuous cornice volume replaces the hidden vertical faces.
    if i==12:
        q=q[normal(q)[:,2]>.0001]
    return q
def chimney():
    # Short cap replaces the top 100 mm of the original shaft, maintaining
    # the measured shaft profile up to 30.8. The feet nest in the roof.
    shaft=box([20.35,3.375,26.30],[21.65,4.775,30.80])
    block=box([20.20,3.225,30.80],[21.8,4.925,31.])
    return np.vstack([shaft[np.abs(normal(shaft)[:,2])<.5],block])
def parapet():
    t=box([-25.24,-9.165,21.71],[13.24,7.315,22.675])
    # Main roof slopes and cornice shade retain the row of dormer openings above this top.
    return t
def main():
    # The two ranges meet at x=13 m. Use a continuous plinth, avoiding a shared internal wall.
    return solid([[-25,-8.925],[13,-8.925],[13,-12.925],[25,-12.925],[25,11.075],[13,11.075],[13,7.075],[-25,7.075]],0.,22.30)
def dormer(x,end):
    # The gable sits on the existing lower slope. The cuts at the bottom are
    # inside the larger enclosing sloped roof.
    y0,y1=((-8.675,-6.275)if end==-1 else(4.425,6.825))
    p=solid([(22.45,x-1.25),(22.45,x+1.25),(24.80,x+1.25),(25.60,x),(24.80,x-1.25)],y0,y1,1)
    # use the middle gable width up to the fascia and retain its eave projection.
    delta=p[:,:,0]-x
    p[(p[:,:,2]>24.),0]+=.15*np.sign(delta)[p[:,:,2]>24.]
    return p
def apron():
    return planar([[(12.8,-13.125),(25.2,-13.125),(25.2,11.275)],[(25.2,11.275),(12.8,11.275),(12.8,-13.125)]],22.08,sign=-1)
def piers(x):
    # Taper the two buttresses between the measured steps.
    def level(z,a,b,y):
        return np.array([[x-a,(11.675 if z==0 else 11.670),z],[x+a,(11.675 if z==0 else 11.670),z],[x+a,y,z],[x-a,y,z]])
    rows=[level(0.,.725,0,12.925),level(3.35,.725,0,12.925),level(3.70,.785,0,13.025),
          level(3.70,.53,0,12.625),level(7.45,.53,0,12.625),
          level(12.15,.43,0,12.425)]
    t=[rows[0][[[2,1,0],[0,3,2]]]]
    for bottom,top in zip(rows,rows[1:]):
        for i in (0,1,2,3):
            if i==0 and bottom[0,2]==top[0,2]:continue
            j=(i+1)%4
            t.append([ [bottom[i],bottom[j],top[j]],[top[j],top[i],bottom[i]] ])
    t.append(rows[-1][[[0,1,2],[2,3,0]]])
    return np.vstack(t)
def arch():
    ring=[(4.15,4.04),(4.15,4.1),(4.825,4.66),(5.305,5.668),(5.65,6.9),
      (5.305,8.132),(4.825,9.14),(4.15,9.7),(4.15,9.76),(12.50,9.76),(12.5,4.04)]
    t=solid(ring,7.275,11.675,1)
    # The faces of the jambs are retained.
    return t[abs(normal(t)[:,0])<.999]
def threshold():
    t=box([4.05,7.075,0.],[9.75,12.475,.18])
    q=box([4.5,7.075,.18],[9.3,7.175,4.6])
    return np.vstack([t[normal(t)[:,1]>-.999],q[(normal(q)[:,1]>-.999)&(normal(q)[:,2]>-.999)]])
def build(d,out,write=True):
    a=asset(d,K,2)
    m=asset(d,K,1)
    w=win(d,2)
    for v in [(-25.24,7.075,21.9),(20.20,3.225,31.),(21.65,4.775,30.90),(-23.1,-8.475,24.80),(-20.3,-6.275,24.80),(6.90,12.14,14.18)]:
        assert np.linalg.norm(m.p-v,axis=1).min()<.0001,v
    parts=OrderedDict()
    b=main()
    parts['sole']=b[normal(b)[:,2]<-.999]
    parts['verticals']=b[abs(normal(b)[:,2])<.5]
    parts['ceiling']=b[normal(b)[:,2]>.999]
    parts['hips']=np.vstack([hip(a,i)for i in (12,20)])
    tg=[]
    for y0,y1 in [(-13.305,-4.075),(2.225,11.455)]:
        t=solid([(22.294,13.),(22.294,25.),(29.0,19.)],y0,y1,1)
        tg.append(t)
    parts['vault']=np.vstack(tg)
    parts['rim']=np.vstack([posted(a,i)for i in (38,47)])
    parts['flue']=chimney()
    parts['apron']=apron()
    parts['course']=parapet()
    parts['dormers']=np.vstack([dormer(x,s) for x in (-21.7,-14.8,-7.9,-1.,5.9)for s in (-1,1)])
    parts['entry']=arch()
    parts['arms']=np.vstack([posted(a,i)for i in (290,296)])
    parts['columns']=np.vstack([piers(x)for x in [3.05,10.75]])
    parts['fronton']=cap()
    parts['base']=threshold()
    removed=add_lips(parts,True)
    t=np.vstack(list(parts.values()))
    print('tris',len(t),{k:len(v)for k,v in parts.items()},flush=True)
    if write:store(out,K,parts)
    wp=w.tri.copy()
    for i,p,r,lo,hi in panes(a,w):
        q=w.group(i);n=r[:,1];d0=lo[1]
        x=float(np.mean(p[:,:,0]));z=lo[2];d1=None
        if z>22.7:
            if x>12:d1=13.305 if n[1]<0 else 11.455
            else:d1=8.675 if n[1]<0 else 6.825
        if lo[1]>11.8 and n[1]>.99:d1=11.675
        if d1 is not None:wp[q]+=(d1+.02-d0)*n
    ws,wr=window_new(a,w,out if write else None,2,wp)
    f=soup(t);w1=soup(ws);cl=clusters(t)
    adjacency=check(f)
    detail=dict(retired=removed,count=len(t),combined=len(t)+len(ws),changes=wr,sections={k:len(v)for k,v in parts.items()},
           geometry=topology(f.p,f.t),crossings=classify(f,w1),support=support(w1,f),cl=cl,planes=adjacency)
    print(detail['geometry'],detail['crossings'],detail['support'],cl[0]['above'],flush=True)
    h,b,_=cover(f,N=480,num=18,el=(.5,6,18,36,60,84))
    detail['back_pixels']=int(b.sum());detail['back_faces']=np.flatnonzero(b).tolist()
    print('sheets',adjacency['same']['count'],'back',b.sum(),flush=True)
    at=0
    for k,v in parts.items():
        u=b[at:at+len(v)]
        if u.sum():print(k,u.sum(),[(int(i),int(u[i]))for i in np.flatnonzero(u)[:5]])
        at+=len(v)
    if write:savej(out/'sections.json',detail)
    return parts,ws
class SocAtlas(Bake):
    density={'hood':1.01,'course':1.15,'apron':.32,'sole':.20,'ceiling':.28,'verticals':1.36,'hips':.82,'vault':1.0,'rim':1.38,'flue':.74,'dormers':1.22,'entry':1.31,'arms':1.0,'columns':1.,'fronton':1.25,'base':1.21}
    reach={'hood':(.15,.26,.13),'course':(.17,.49,.14),'apron':(.23,.61,.18),'sole':(.02,.055,.69),'ceiling':(.02,.03,.69),'verticals':(.52,.35,.19),'hips':(.05,.34,.30),'vault':(.32,.20,.22),
          'rim':(.45,.25,.12),'flue':(.12,.13,.31),'dormers':(.55,.4,.18),'entry':(.63,.24,.14),
          'arms':(.30,.14,.21),'columns':(.11,.25,.31),'fronton':(.31,.45,.16),'base':(.11,.31,.21)}
def run(d,out,grid=0):
    build(d,out,grid>=0)
    if grid>0:SocAtlas(d,out/'geo',out,K,1024,5).apply(grid)
if __name__=='__main__':run(P(sys.argv[1]),P(sys.argv[2]),int(sys.argv[3]))
