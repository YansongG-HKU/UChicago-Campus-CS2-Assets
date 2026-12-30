"""Match the middle course to the near sill. Isolate the 420 mm tread from the 420 mm belt."""
from reg_fit import *
from surface import replace,write,digest
def moved(a,stage=True):
    p=a.p.copy()
    x,y,z=p.T
    lid=(abs(y+20.3475)<.0001)&(abs(z-.84)<.0001)&(x>=8.89)&(x<=28.21)
    chamber=(abs(y+20.3575)<.0001)&(x>=9.145)&(x<=27.941)
    assert len(np.unique(x[lid].round(3)))==2 and chamber.sum()==12
    # Keep the 0.84 m platform and retreat only the projecting lip of the inner room.
    landing=((abs(x-8.9)<.0001)|(abs(x-28.2)<.0001))&((abs(y+21.0375)<.0001)|(abs(y+20.3475)<.0001))&(z<.841)
    p[landing]=p[landing].round(4)
    y[chamber]=-20.3475
    ring=(abs(z-.42)<.0001)|(abs(z-.505)<.0001)
    step=(x>=14.59)&(x<=22.61)&(y<-22.1)&(y>-22.9)&ring
    if a.level==1 and stage:
        assert step.any() and np.all(abs(z[step]-.42)<.0001)
        z[ring&~step]-=.04
    changed=(abs(p-a.p).max(1)>1.e-7)
    n0=normal(a.tri);n1=normal(p[a.t]);s=(n0*n1).sum(1)
    print('shift',a.level,changed.sum(),lid.sum(),chamber.sum(),ring.sum(),step.sum(),'tilted',sum(s<.999999),s.min())
    return p,dict(lip_points=int(lid.sum()),floor_points=int(chamber.sum()),modified=int(changed.sum()),
      course_controls=int(sum(ring&~step))if a.level else 0,protected_tread=int(step.sum()),normal_cos=float(s.min()))
def edit(d,out,l):
    a=asset(d,R,l);p,info=moved(a)
    m=soup(p[a.t])
    assert not test(m)['same']['count']
    assert info['normal_cos']>.99999
    replace(a.g,'Vertices',p@a.inv)
    f=out/'edits'/R/a.name;f.parent.mkdir(exist_ok=True,parents=True)
    write(a.root,a.version,f)
    info.update(before=digest(a.f),after=digest(f))
    savej(out/'records'/('courses'+str(l)+'.json'),info)
