"""Recover the field house low stone courses from their middle-tier sections."""
from fieldhouse import *
import grade_sections
def station(x,y,z0,z1,z2):
    return np.array([[x,y,z0],[x,y,z1],[x,y,z2]])
def section(u,t,axis,direction):
    p=np.zeros((3,3));p[:,axis]=u;p[:,1-axis]=direction*np.array([t[0],t[1],t[0]])
    p[:,2]=[.275,.35,.425]
    return p
def flange(rings,left=False,right=False):
    result=[]
    for idx,(a,b)in enumerate(zip(rings,rings[1:])):
        center=(a+b).mean(0)*.5
        sides=[]
        if left and not idx:sides.append(a)
        if right and idx==len(rings)-2:sides.append(b)
        for i in (0,1):
            j=i+1;sides.extend([[a[i],a[j],b[j]],[b[j],b[i],a[i]]])
        result.append(oriented(sides,center))
    return np.vstack(result)
def courses(m):
    # At the short walls end the course *inside* the three treads, as in LOD1.
    # Mitre the two exterior bands where they meet.
    out=[];refs=[]
    for g,ii in m.groups.items():
        l,h=bounds(m.tri[ii])
        if abs(l[2]-.275)<.001 and abs(h[2]-.425)<.001:refs.append(g)
    assert len(refs)==20
    for s in [-1,1]:
        for start,end in [(-44.915,44.915),(-50.915,-47.255),(47.255,50.915)]:
            out.append(flange([section(x,(25.144,25.32),0,s)for x in [start,end]],True,True))
        out.append(flange([section(y,(56.084,56.26),1,s)for y in [-14.83,14.83]]))
        for q in (-1,1):
            tip=section(53.255*s,(25.144,25.32),0,q)
            bend=section(56.084*s,(25.144,25.32),0,q);bend[1,0]=56.26*s
            foot=section(21.17*q,(56.084,56.26),1,s)
            out.append(flange([tip,bend,foot],True,False))
    return np.vstack(out),sorted(refs)
def refine(root,dest,config):
    lt=dict(config)
    m=asset(root,K,1);b=asset(root,K,2)
    mods={}
    x=lt['columns']
    idx=((abs(x.mean(1)[:,0])<56.072)&(abs(normal(x)[:,0])>.999))|(normal(x)[:,2]<-.99)
    assert idx.sum()==48
    mods['columns']=idx
    x=lt['steps']
    idx=(abs(x.mean(1)[:,0])<56.086)&(abs(normal(x)[:,0])>.999)
    assert idx.sum()==8
    mods['steps']=idx
    x=lt['edge']
    idx=(abs(normal(x)[:,1])>.9)&(np.ptp(x[:,:,1],axis=1)<.05)
    assert idx.sum()==4
    mods['edge']=idx
    # Use a five-point profile at all four vent tops. Keep the measured width, lip and ridge.
    alt=[]
    for vent,cap in zip([29526,29570,29614,29658],[29534,29578,29622,29666]):
        l,h=bounds(m.tri[m.group(vent)]);u,v=bounds(m.tri[m.group(cap)])
        assert np.isclose(h[2],23.)and np.isclose(v[2],23.16)
        alt.append(solid([[l[1],l[2]],[h[1],l[2]],[v[1],v[2]-.11],[0,v[2]],[u[1],v[2]-.11]],l[0],h[0],0))
    lt['hood']=np.vstack(alt)
    r=m.tri[m.group(29479)].copy()
    assert len(r)==12
    r[:,:,0]=np.sign(r[:,:,0])*55.668
    # End caps now inside the two solid stone gables. Retain the free-standing upper edges.
    lt['ridge']=r;mods['ridge']=np.abs(normal(r)[:,0])>.99
    lt['course'],sids=courses(m)
    all_t=np.vstack(list(lt.values()))
    remove=np.concatenate([mods[n]if n in mods else np.zeros(len(x),bool) for n,x in lt.items()])
    assert remove.sum()==64
    i=np.flatnonzero(remove)
    front,back=exposure(soup(all_t),i,n=10,num=48,drop=set(i))
    assert not (front+back).any(),[(id,x,y)for id,x,y in zip(i,front,back)if x+y]
    for name,drop in mods.items():lt[name]=lt[name][~drop]
    t=store(dest,K,lt)
    hit=check(soup(t))
    tg=tags(t,(.0005,))[0]
    separate=[desc(t[tg==i])for i in np.unique(tg)if t[tg==i,:,2].min()>.01]
    print('contact',separate,hit,flush=True)
    assert not separate and not hit['same']['count']
    a=asset(root,K,0);new=soup(t)
    summ=grade_sections.check([(mesh.p,mesh.t)for mesh in [a,m,new]])['mid_far']
    print({k:v for k,v in summ.items()if not isinstance(v,list)},flush=True)
    savej(dest/'course.json',dict(retired={k:np.flatnonzero(x).tolist()for k,x in mods.items()},occlusion=dict(rays=48*14*55*len(i),tested=i.tolist(),front=front.tolist(),back=back.tolist()),source_bands=sids,planar=hit,separate=separate,grade=summ))
class Rich(Field):
    density={**Field.density,'course':.39}
    reach={**Field.reach,'course':(.18,.31,.11)}
def variant(root,out,grid=3,size=1024):
    base=out/'initial'
    build(root,base)
    src=np.load(base/'geo'/(K+'.npz'))
    t=src['p'][src['t']];labels=src['names']
    groups={name:t[labels==name]for name in dict.fromkeys(labels)}
    refine(root,out,groups)
    if grid:Rich(root,out/'geo',out,K,size,5).apply(grid)
if __name__=='__main__':variant(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
