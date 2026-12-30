"""Match all visible parallax charts. Remove embedded strips and the occluded reverse glazing after seating."""
from ih_tall import *
from plane_clip import project,validate,limits,sign_ok,unsafe,measure
from section_views import angular
from layer_sweep import texture_a
cuts=list(range(42,139,12))+list(range(222,383,20))
blind=list(range(1438,1484,4))
capside=[2,4,548,726,728,730]
def clipped(d,l):
    w=windows(d,K,l);m=limits(readmesh(d,K,l))
    change={};info={}
    for i in cuts:
        ix=w.group(i);t=w.tri[ix];q=w.q[ix];n=normal(t)[0]
        p,h,hide,data=project(m,t,q,n,limit=.5,grid=.00001)
        good=validate(m,t,hide,n,limit=.5)
        assert good["valid"] and sign_ok(h) and not unsafe(h).any()
        change[i]=(p,h)
        info[i]=dict(removed=hide.tolist(),profile=data,check=good)
    return change,info
def regular(d):
    w=windows(d,K,0)
    other=windows(d,K,1)
    assert abs(other.tri-w.tri).max()<.00006 and abs(other.q-w.q).max()<.000001
    change,info=clipped(d,0)
    body=[];coords=[];source=[];far=[]
    for i,ix in sorted(w.groups.items()):
        if i in blind:continue
        t,q=change.get(i,(w.tri[ix],w.q[ix]))
        move=.50
        if 1206<=i<1218 or 1236<=i<1248:
            move=.1055;t=t-normal(t)[:,None,:]*.0055
        if i>=1436:move=-.48
        if i in capside:move=.49
        body.extend(t);coords.extend(q);source+=[int(i)]*len(t)
        far.extend(t+normal(t)[:,None,:]*move)
    q=np.array(coords);assert sign_ok(q) and not unsafe(q).any()
    for v in ('f2','f4'):
        qa=measure(q.astype(v).astype('f8'));assert qa['small']==qa['intersections']==0
    return np.array(body),q,np.array(far),source,info
def blocked(d,l,info,N=18,B=31):
    w=windows(d,K,l);m=readmesh(d,K,l);alpha=texture_a(d,K,l)
    out={}
    for i in cuts+blind:
        t=w.tri[w.group(i)];n=normal(t)[0]
        h=t if i in blind else np.array(info[i]['removed'])
        angles=angular(m,h,n,alpha,density=N,num=B)
        angles['area_m2']=round(float(np.linalg.norm(np.cross(h[:,1]-h[:,0],h[:,2]-h[:,0]),axis=1).sum()/2),7)
        out[i]=angles
    return out
def align(d,b,out):
    t,q,f,src,info=regular(d)
    m=soup(shape(d));hits=cross(m,soup(f))[0]
    assert not hits,hits
    for l,x in enumerate((t,t,f)):
        w=windows(d,K,l)
        refs={'original_panel':src}
        if l<2:
            refs['pillars']=info
            refs['angular']=proof=blocked(b,l,info)
            assert not any(a['escaped']for a in proof.values()),[(i,a)for i,a in proof.items()if a['escaped']]
        res=w.write(out/'edits',np.arange(len(w.tri)),x,q,flat(x),eps=1.e-7)
        refs["windows"]=res
        print(l,res['after'],flush=True)
        savej(out/'records'/K/('planes%d.json'%l),refs)
if __name__=='__main__':align(*map(P,sys.argv[1:4]))
