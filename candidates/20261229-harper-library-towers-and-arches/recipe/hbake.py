from heaves import *
from building_parts import Bake,store
from sharp_shell import sharp
class LibraryDistant(Bake):
    density={'foundation':.19,'front':1.44,'side':1.29,'roof':.89,'steps':1.25,'trim':.94,'cap':.85,'band':.82,'portal':1.71}
    reach={'front':(.55,1.02,.68),'side':(.54,1.13,.65),'roof':(.45,1.18,.55),'portal':(.67,1.07,.63),
           'steps':(.58,1.18,.6),'cap':(.62,1.62,.43),'band':(.51,1.19,.26),'trim':(.33,.81,.58),'foundation':(.11,.62,.52)}
def finials(x,g,closed):
    pin=pins(x,g)
    mask=normal(pin)[:,2]<-.99999
    caps=pin[mask]
    assert len(caps)==8
    # Keep each open end inside a solid parapet. At the elevation
    # of the cap the ledge slopes inward toward the top rail.
    m=soup(closed);count=0
    for t in caps:
        assert np.ptp(t[:,2])<1.e-7 and 34.0012<t[0,2]<34.85
        j=0 if t[:,0].mean()<0 else 1
        i=(21588,43588)[j]
        T,b,p=frame(x,g)
        lo,hi=b(i)
        a,r=b(40122)
        z=t[0,2];z0=r[2];z1=b(i+5226)[1][2]
        k=(z-z0)/(z1-z0)
        e=(1.-k)*np.array([.61,.608])+k*np.array([.35,.348])
        rect=sh.box(*(lo[:2]-e),*(hi[:2]+e))
        void=sh.box(*(lo[:2]+.32),*(hi[:2]-.32))
        assert (rect-void).buffer(-.001).contains(sh.Polygon(t[:,:2]))
        points=np.vstack([t,Wgrid(17)@t]);count+=len(points)
        for sign in (-1.,1.):
            n=np.broadcast_to([0.,0.,sign],points.shape)
            f,h,s=m.cast(points,n)
            assert (f>=0).all()and(h>.0001).all()and((n*m.n[f]).sum(1)>.05).all()
    return pin[~mask],count
def select(x,g):
    main=body(x,g,2)
    f,count=finials(x,g,main)
    a=post(x,g)
    d=make_side(x,g,main,True,True,0)
    return main,np.vstack([a,f]),d
def slices(T):
    main,fin,twist=T
    m=np.vstack(T);n=normal(m)
    x,y,z=m.mean(1).T
    label=np.repeat(np.asarray(['front'],dtype='<U16'),len(m))
    label[abs(n[:,0])>.55]='side'
    label[(z>18.)&(n[:,2]>.1)]='roof'
    label[(z>33.3)&(abs(n[:,2])<.9)]='band'
    label[(abs(x)<4.5)&(y>9.7)&(z<4.3)]='portal'
    label[(y>12.41)&(z<21.)]='steps'
    label[len(main):len(main)+len(fin)]='cap'
    label[len(main)+len(fin):]='trim'
    label[(m[:,:,2].max(1)<.0002)&(n[:,2]<-.99)]='foundation'
    return OrderedDict((k,m[label==k])for k in dict.fromkeys(label))
def apply(src,x,g,y,u,out,grid):
    v=windows_far(y)
    T=select(x,g)
    t=store(out,A,slices(T));sharp(out,A)
    assert len(t)==496
    m=soup(t);c=clusters(t,(.001,))[0]
    assert not c['above']
    planes=test(m)
    assert not planes['same']['count']and not planes['opposed']['count']
    q=classify(m,soup(v))
    assert not q['return_edges'] and not q['interior']
    report(t,v)
    w=windows(src,2)
    note=w.write(out/'edits',np.arange(len(w.t)),v,u,flat(v),eps=1.e-8)
    savej(out/'records'/'panes2.json',note)
    obj=LibraryDistant(src,out/'geo',out,A,1024,5)
    obj.apply(grid)
