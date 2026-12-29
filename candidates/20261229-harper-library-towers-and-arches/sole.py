"""Compare the complete support plane as well as projections that include the eaves."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from hsurvey import floor,A,j,savej,readmesh,sh,np,project,raster
def probe(d,N):
    a,b=[readmesh(d,A,l)for l in (1,2)]
    s=floor(a).simplify(.00010)
    w=floor(b).simplify(.00010)
    grid,step,o=project([(m.p,m.t)for m in [a,b]],0,90,N)
    highs=[raster(x,m.t,N)[0]for x,m in zip(grid,[a,b])]
    lows=[-raster(x*[1,1,-1],m.t,N)[0]for x,m in zip(grid,[a,b])]
    ok=(highs[0]>2)&(highs[1]>2)
    low=ok&(np.minimum(*lows)<.35)&(abs(np.where(ok,lows[0],0)-np.where(ok,lows[1],0))>1.)
    Y,X=np.where(low)
    xy=np.c_[X+.5,Y+.5]*step+o
    both=sh.contains_xy(w&s,xy[:,0],xy[:,1])
    return dict(middle_m2=s.area,far_m2=w.area,missing_m2=(s-w).area,extra_m2=(w-s).area,
        floor_xor_m2=(w^s).area,shared_at_foot_m2=(w&s).area,
        resolution=N,low_vs_overhang_m2=round(float(step**2*low.sum()),6),points=len(Y),
        also_in_both_footprints=int(both.sum()),
        ranges=[np.array([v[low].min(),v[low].max()]).round(5).tolist()if len(Y)else []for v in lows])
r={k:[probe(root/k,N) for N in (768,1536,3120)]for k in ('before','after')}
assert r['before'][0]['floor_xor_m2']>r['after'][0]['floor_xor_m2']
assert not any(v['also_in_both_footprints']for v in r['after'])
if (pkg/'sole.json').exists():assert j(pkg/'sole.json')==r
else:savej(root/'sole.json',r)
