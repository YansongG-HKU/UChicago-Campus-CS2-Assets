from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('enable assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'analysis-native',pkg/'recipe',pkg,tools,tools/'tools']))
from geo import *
from r_anchor_tests import endpoints,soup
from edge_class import classify
from visibility import cover
from uv_match import canonical
from habitat import audit
K=key("RatnerAthletics")
def band(m):
    # Probe BOTH body and dedicated window geometry, including the first
    # 4 mm of the façade. Do not equate these hits with a geographic datum.
    tests=defaultdict(list);levels=[.004,.014,.024,.034,.044,.071,.151]
    for y,n in [(2.,1.),(58.,-1.),(-58.,1.),(-16.,-1.)]:
        x,z=np.meshgrid(np.arange(-23.58,28.67,.025),levels)
        q=np.c_[x.ravel(),np.full(x.size,y),z.ravel()]
        tests['ends'].append((q,[0.,n,0.]))
    for lo,hi in [(-58.,-16.),(2.,58.)]:
        y,z=np.meshgrid(np.arange(lo+.18,hi-.16,.025),levels)
        # Lower two points on the glazing line of the existing tilted wall.
        q=np.c_[28.805+1.50*(z.ravel()-.04149)/12.23726,y.ravel(),z.ravel()]
        tests['curtain'].append((q,[-1.,0.,0.]))
    y,z=np.meshgrid(np.arange(-31.45,53.45,.025),levels)
    tests['service'].append((np.c_[np.full(y.size,-31.195),y.ravel(),z.ravel()],[1.,0.,0.]))
    ans={}
    for k,series in tests.items():
        res=[]
        for q,d in series:
            i,h,_=m.cast(q-np.array(d)*.008,np.broadcast_to(d,q.shape))
            res.append(np.vstack([q[:,2],abs(h-.008)]))
        z,h=np.hstack(res)
        miss=h>.007
        ans[k]=dict(n=len(z),miss=int(miss.sum()),miss_by_level=[int((miss&(abs(z-u)<.0001)).sum())for u in levels],max_on_match=round(float(h[~miss].max(initial=0.)),6))
    return ans
def outline(m):
    x=np.arange(-23.68,30.29,.01)
    y=np.array([-56.4,-55.1,55.1,56.4])
    x,y=np.meshgrid(x,y)
    # Sample complete roofs including small retained seams. The four lines
    # avoid primary mast stations. All versions use exactly the same cuts.
    q=np.c_[x.ravel(),y.ravel(),np.full(x.size,17.)]
    ix,h,_=m.cast(q,np.broadcast_to([0.,0.,-1.],q.shape))
    return np.where(ix<0,np.nan,17.-h)
def curve(d):
    a=[outline(readmesh(d,K,l))for l in range(3)]
    out=[]
    for q,r in zip(a,a[1:]):
        u=abs(q-r);ok=np.isfinite(u)
        out.append(dict(n=len(q),empty=int((~ok).sum()),max_m=round(float(u[ok].max()),6),
            p90_m=round(float(np.percentile(u[ok],90)),6),beyond_25cm=int((u>.25).sum())))
    return out
def stairs(m):
    x,y=np.meshgrid(np.arange(30.76,32.19,.01),np.arange(-8.55,-1.45,.012))
    q=np.c_[x.ravel(),y.ravel(),np.full(x.size,.402)]
    i,h,_=m.cast(q,np.broadcast_to([0.,0.,-1.],q.shape))
    expected=np.select([q[:,0]<31.335,q[:,0]<31.765],[.40149,.28149],.16149)
    ok=(i>=0)&(h<.46)
    return dict(n=len(i),empty=int((~ok).sum()),outside_1mm=int((abs(.402-h-expected)>.001).sum()),
        max_on_hits_m=round(float(abs(.402-h[ok]-expected[ok]).max(initial=0)),6))
def measure(d):
    v=[];first=readmesh(d,K,0,'_Win')
    for l in range(3):
        a=readmesh(d,K,l);w=readmesh(d,K,l,'_Win');u=soup(np.vstack([a.tri,w.tri]))
        t=endpoints(a)
        peaks=[]
        for station in [-48,-26,10,30,50]:
            pts=a.p[(abs(a.p[:,1]-station)<1)&(a.p[:,0]<-10.)&(a.p[:,0]>-11.5)]
            peaks.append(round(float(pts[:,2].max()),6))
        h,b,_=cover(u,N=420,num=18,el=(.5,6,18,36,60,84))
        bands=band(u)
        e=dict(mast_peaks_m=peaks,area_samples=bands,miss=sum(q['miss']for q in bands.values()),
          anchors=t,unseated=sum(not x['seated']for x in t),contacts=classify(a,w),stair=stairs(a),
          shared_uv=canonical(first.uv)==canonical(w.uv),
          projected_backs=dict(body=int(b[:len(a.t)].sum()),window=int(b[len(a.t):].sum())))
        print(d.name,l,len(t),e['unseated'],e['miss'],e['projected_backs'],e['contacts']['interior'],e['stair'],flush=True)
        v.append(e)
    return dict(lod=v,profile=curve(d),grade=audit(d,K))
def test_pair(b,a):
    result=dict(before=measure(b),after=measure(a))
    for i,x in enumerate(result['after']['lod']):
        assert x['shared_uv'] and max(abs(k-30.56298)for k in x['mast_peaks_m'])<.00005
        assert len(x['anchors'])==[165,165,40][i] and not x['unseated']
        assert not x['miss'] and not x['stair']['empty']
        if i<2:assert not x['stair']['outside_1mm']
    return result
if __name__=='__main__':
    obj=test_pair(root/'before',root/'after')
    if (pkg/'anchors.json').exists():assert j(pkg/'anchors.json')==obj
    else:savej(root/'anchors.json',obj)
