"""Keep the original near and middle parallax charts. Crop two obscured rectangles at the wing wall."""
from geo import *
from plane_clip import windows,sign_ok
from section_views import angular
from layer_sweep import texture_a
from guard8 import unsafe
from glass_metrics import measure
K='Chicago/LoganArts'
def transform(w,i,ax,x,side):
    t=w.tri[w.group(i)].copy()
    # The door opening ends on the unchanged interior plane X = -5.975.
    assert len(t)==2 and np.ptp(t[:,:,1])<.00001
    lo=t[:,:,ax].min();hi=t[:,:,ax].max()
    assert lo<x<hi
    s=np.delete(t,1,2).reshape(-1,2)
    R=np.c_[s,np.ones(6)]
    q=w.q[w.group(i)]
    J=np.linalg.lstsq(R,q.reshape(-1,2),rcond=None)[0]
    assert np.max(abs(R@J-q.reshape(-1,2)))<.000001
    if side==1:t[:,:,ax][t[:,:,ax]<lo+.0001]=x
    else:t[:,:,ax][t[:,:,ax]>hi-.0001]=x
    h=np.c_[np.delete(t,1,2).reshape(-1,2),np.ones(6)]@J
    return t,h.reshape(-1,3,2)
def transfer(w,f):
    stats=[]
    for i in range(0,36,2):
        ix=w.group(i);t=w.tri[ix];q=w.q[ix]
        ax=np.argmax(abs(normal(t)[0]))
        u=np.delete(t,ax,2).reshape(-1,2);A=np.c_[u,np.ones(len(u))]
        J=np.linalg.lstsq(A,q.reshape(-1,2),rcond=None)[0]
        if f.level<2:ids=f.group(i)
        elif i<22:ids=f.group(i)
        elif i==22:ids=np.arange(26,40)
        elif i<=26:ids=f.group(i-2)
        else:ids=f.group(i+12)
        y=np.delete(f.tri[ids],ax,2).reshape(-1,2)
        e=float(np.max(abs(np.c_[y,np.ones(len(y))]@J-f.q[ids].reshape(-1,2))))
        location=float(np.max(abs(f.tri[ids,:,ax]-t[0,0,ax])))
        assert e<(.000068 if i==22 else .000001),e
        assert (normal(f.tri[ids])@normal(t)[0]).min()>.99999
        stats.append(dict(panel=i,old_indices=ids.tolist(),peak_planar_error_uv=e,old_depth_difference_m=location))
    return stats
def mask(d,l,density=20,steps=40):
    m=readmesh(d,K,l);alpha=texture_a(d,K,l);w=windows(d,K,l)
    old=w.level==2 and len(w.tri)==48
    stats={}
    for i in ([24,40,42]if old else [26,28,30]):
        t=w.tri[w.group(i)];n=normal(t)[0]
        if i==(24 if old else 26):
            hidden=t
        else:
            hidden,_=transform(w,i,0,-5.975,-1)
        stats[i]=angular(m,hidden,n,alpha,density=density,num=steps)
        stats[i]['area_m2']=round(float((np.linalg.norm(np.cross(hidden[:,1]-hidden[:,0],hidden[:,2]-hidden[:,0]),axis=1)/2).sum()),6)
    return stats
def align(d,out):
    w=windows(d,K,0)
    t=w.tri.copy();q=w.q.copy()
    for i in [28,30]:
        ix=w.group(i)
        t[ix],q[ix]=transform(w,i,0,-5.975,1)
    t,q=np.delete(t,w.group(26),0),np.delete(q,w.group(26),0)
    assert len(t)==34 and not unsafe(q).any()
    for prec in ('f2','f4'):
        info=measure(q.astype(prec).astype('f8'))
        assert not (info['small']or info['intersections'])
    for l in range(3):
        f=windows(d,K,l)
        refs=mask(d,l)
        assert not sum(s['escaped']for s in refs.values()),refs
        rec=dict(removed=refs,near_coordinates=transfer(w,f))
        actual=t.copy()
        if l==2:
            # Eleven shallow 180 mm returns become a baked plane. Preserve 10 mm room offset.
            # The top balcony recess, side light and doors keep their measured depth.
            actual[:22]+=.190*normal(t[:22])[:,None,:]
            rec['flat_return_offset_m']=.19
        res=f.write(out/'edits',np.arange(len(f.tri)),actual,q,flat(actual),eps=1.e-7)
        print(l,res['after'],refs,flush=True)
        rec['written']=res;savej(out/'records'/K/('light%d.json'%l),rec)
if __name__=='__main__':align(*map(P,sys.argv[1:3]))
