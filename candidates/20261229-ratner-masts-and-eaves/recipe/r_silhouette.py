"""Decimated cladding and folded roof sections reusing the measured hall profile."""
from r_folds import *
from r_elevate import win,K,clusters,classify,test,TOP
from building_parts import planar,solid,box,store,OrderedDict,oriented,Bake,check
from components import topology
from visibility import cover
from window_match import support
import shapely as sh
def panel(poly,axis,y,sign):
    shape=sh.Polygon(np.asarray(poly)[:,[(axis+1)%3,(axis+2)%3]])
    assert shape.is_valid
    return planar([sh.get_coordinates(t)[:3] for t in sh.get_parts(sh.constrained_delaunay_triangles(shape))],y,axis,sign)
def profile(w):
    v=w.tri.reshape(-1,3)
    p=v[(abs(v[:,1]-2.)<.0002)&(v[:,0]>=-23.696)&(v[:,2]>7.)]
    x=np.linspace(-23.695,30.305,25)
    z=np.array([p[abs(p[:,0]-u)<.00008,2].max()for u in x])
    # The highest inclined pane is 30 mm above the end of the ribbon.
    z[-1]=float(np.max(v[(abs(v[:,0]-30.305)<.00006)&(abs(v[:,1]+58.)<.0001)&(v[:,2]<12.26),2]))
    assert abs(z[-1]-12.24874)<.00006
    return x,z
def ranges(w):
    x,z=profile(w)
    ix=[0,3,8,11,14,18,24]
    rise=np.interp(x,x[ix],z[ix])-z
    assert rise.min()>-.21 and rise.max()<.18
    top=z[ix]+.45;x=x[ix]
    roof=[];end=[];west=[];fold=[]
    for lo,hi in [(-58.,-16.),(2.,58.)]:
        y0=lo+.004;y1=hi-.004
        def section(y,h):return np.c_[x,np.full(len(x),y),top-h]
        def join(left,right,u):
            return [face([a,b,d,c],u)for a,b,c,d in zip(left,left[1:],right,right[1:])]
        a=section(lo-.80,0);b=section(hi+.80,0)
        roof.extend(join(a,b,[0,0,1]))
        for sign,y,p in [(-1,y0,a),(1,y1,b)]:
            q=section(y,.224);q[-1,2]=TOP+.020
            fold.extend(join(p,q,[0.,sign,-1.]))
            # Keep the wall behind the full clerestory. At its corner
            # match the plane of the sloping curtain.
            wall=np.vstack([q,[incline(0.)-.004,y,0.],[x[0],y,0.]])
            end.append(panel(wall,1,y,sign))
            for j,nt in [(0,-1),(-1,1)]:
                r=np.array([p[j,0],y,p[j,2]])
                fold.append(panel([p[j],q[j],r],0,r[0],nt))
        for j,nt in [(0,-1),(-1,1)]:
            u=x[j]
            z0=TOP+.020 if j==-1 else 0.
            r=u
            s=face([[r,y0,z0],[r,y1,z0],[u,y1,top[j]],[u,y0,top[j]]],[nt,0.,0.])
            (west if nt==-1 else fold).append(s)
    glass=[];zt=TOP+.020
    for a,b in [(-58.,-16.),(2.,58.)]:
        glass.append(face([[incline(0.)-.004 if z==0. else 30.305,y,z]for y,z in [(a+.004,0.),(b-.004,0.),(b-.004,zt),(a+.004,zt)]],[1.,0.,0.]))
    return dict(screen=np.vstack(glass),wave=np.vstack(roof),ends=np.vstack(end),edges=np.vstack(fold),west=np.vstack(west))
def rotunda():
    # Keep the exact layout around the inclined roof and curved glass.
    ix=np.arange(28)
    t=2*np.pi*ix/28
    xy=np.c_[16.305+14*np.cos(t),-5.+14*np.sin(t)]
    p=solid(xy,0.,13.04149)
    high=p[:,:,2]>1.
    p[high,2]-=.32*(p[high,0]-16.305)
    n=normal(p)
    return dict(core=p[abs(n[:,2])<.5],cap=p[n[:,2]>.5],sole=p[n[:,2]<-.5])
def connection():
    shell=box([-31.195,-31.5,0.],[-18.195,53.5,7.64149])
    wing=box([-18.195,-11.5,0.],[-4.695,1.5,8.28149])
    large=box([-31.395,-31.7,7.64149],[-17.995,53.7,7.88149])
    inner=box([-26.695,-11.5,7.88149],[-18.195,1.5,8.28149])
    service=[shell[normal(shell)[:,2]<.5],wing[(normal(wing)[:,0]>-.5)&(normal(wing)[:,2]<.5)]]
    service.append(inner[(abs(normal(inner)[:,1])>.5)|(normal(inner)[:,0]<-.5)])
    small=face([[-26.695,-11.5,8.28149],[-4.695,-11.5,8.28149],[-4.695,1.5,8.28149],[-26.695,1.5,8.28149]],[0,0,1])
    tower=box([-32.191,-1.496,0.],[-29.195,7.496,11.04149])
    apron=box([-32.191,-1.496,0.],[-31.195,7.496,11.04149])
    tower=np.vstack([tower[normal(tower)[:,2]>-.5],apron[normal(apron)[:,2]<-.5]])
    return dict(red=np.vstack(service),utility=np.vstack([large,small,tower]))
def arcade():
    # Sloping 120 mm rim across the existing canopy width. Both ends are within the halls.
    t=np.linspace(-np.pi*2/7,np.pi*2/7,5)
    c=np.array([16.305,-5.,0.])
    r=np.c_[np.cos(t),np.sin(t),np.zeros(len(t))]
    x=c+r*15.50+[0.,0.,3.34149]
    y=c+r*13.18+[0.,0.,3.34149]
    u=[]
    for i in range(len(t)-1):
        j=i+1
        u.extend([face([x[i],x[j],y[j],y[i]],[0.,0.,1.]),face([x[i],x[j],x[j]-[0.,0.,.12],x[i]-[0.,0.,.12]],r[i])])
    return np.vstack(u)
def doors():
    parts=[]
    for y in (30.,-37.):
        profile=[[0.,incline(0.)+.00017],[0.,29.515],[.22149,29.254],[3.07149,29.254],[3.07149,incline(3.07149)+.00017]]
        obj=solid(profile,y-1.9,y+1.9,1)
        n=normal(obj)
        parts.append(obj[n[:,0]>-.9])
    def fall(t):
        h=t[:,:,2];rim=abs(h-.40149)<1.e-5
        t[rim,2]=.40149-(t[rim,0]-30.33017)*.24/(32.195-30.33017)
        return t
    central=fall(box([30.33017,-7.90,.40149],[30.484,-2.10,3.25149]))
    n=normal(central);parts.append(central[(n[:,0]>-.99)&(n[:,2]>-.99)])
    step=fall(box([30.33017,-8.75,0.],[32.195,-1.25,.40149]))
    parts.append(step[normal(step)[:,0]>-.83])
    return np.vstack(parts)
from r_rods import supported
def build(d,out,write=False):
    w=win(d,1);a=asset(d,K,1)
    parts=OrderedDict()
    parts.update(ranges(w));parts.update(rotunda());parts.update(connection())
    parts['awning']=arcade();parts['doors']=doors()
    parts.update(supported(soup(parts["wave"])))
    t=np.vstack(list(parts.values()))
    print(len(t),{k:len(p)for k,p in parts.items()},flush=True)
    if write:store(out,K,parts)
    b=soup(t)
    win2=win(d,2);ws=w.tri;ww=soup(ws)
    info={}
    if write:info=win2.write(out/'edits',np.arange(len(win2.t)),w.tri,w.q,w.n,eps=1e-9)
    same=check(b);foot=clusters(t)
    print(same['same']['count'],same['opposed']['count'],topology(b.p,b.t),foot[0]['above'],flush=True)
    print([(x['first'],x['faces'],x['lo'])for x in foot[0]['largest'][:6]])
    v=classify(b,ww)
    print(v,support(ww,b),flush=True)
    extra={}
    for h,m in enumerate([b,soup(np.vstack([t,ws]))]):
        hit,back,_=cover(m,N=420,num=18,el=(.5,6,18,36,60,84))
        at=0;hitsets={}
        for k,r in parts.items():
            num=int(back[at:at+len(r)].sum());at+=len(r)
            if num:hitsets[k]=num
        extra[str(h)]=dict(total=int(back.sum()),parts=hitsets)
        print('back',back.sum(),hitsets,flush=True)
    if write:savej(out/'sections.json',dict(assignments={k:len(n)for k,n in parts.items()},sheets=same,foot=foot,screen=v,back=extra,window=info))
    return parts,ws
if __name__=='__main__':build(P(sys.argv[1]),P('unused'))
