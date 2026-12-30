"""Reproducible parallax surface and room backing screen. Includes apertures whose back is a separate object.
Only tests real triangles here. A cutout, a deliberate muntin or a hidden region all need separate review.
"""
from geo import *
from proper_cuts import section
from rays import points,samples4
from edge_class import classify
import shapely as sh
def cross(m,w):
    # The three strongest culling tests use only the layer bounds.
    lo,hi=m.tri.min(1),m.tri.max(1)
    tree=sh.STRtree(sh.box(lo[:,0],lo[:,1],hi[:,0],hi[:,1]))
    group(w)
    found=[];curve=[]
    for i,ix in w.groups.items():
        t=w.tri[ix];n=w.n[i]
        a,b=bounds(t);a-=.00021;b+=.00021
        j=tree.query(sh.box(a[0],a[1],b[0],b[1]))
        use=j[(hi[j,2]>a[2])&(lo[j,2]<b[2])]
        if not len(use):continue
        v=m.tri[np.sort(use)]
        hit=section(v,t,n,.0001)
        if hit is None:curve.append(int(i))
        elif hit.length>.0001:
            interior=section(v,t,n,.001)
            found.append([int(i),round(float(hit.length),7),round(float(interior.length),7)])
    return found,curve
def scan(d,k,l):
    m=readmesh(d,k,l);w=readmesh(d,k,l,'_Win')
    if w is None:return dict(count=0)
    cuts,other=cross(m,w)
    p,n,_=points(w,samples4())
    f,h,_=m.cast(p+n*.00008,-n);u,b,_=m.cast(p+n*.00008,n)
    live=h<=1.
    return dict(count=len(w.t),area_m2=round(float(w.area.sum()),6),panels=len(w.groups),hits=cuts,curved=other,
        section_01_mm_m=round(sum(r[1]for r in cuts),5),section_1_mm_m=round(sum(r[2]for r in cuts),5),
        rear_points=len(p),rear_over_1m=int((~live).sum()),rear_under_03mm=int(((h-.00008)<.0003).sum()),front_under_9mm=int((b<.009).sum()),
        rear_mm_q0_25_50_75_100=np.percentile(h[live]*1000.-.08,[0,25,50,75,100]).round(4).tolist() if live.any()else [],
        edges=classify(m,w))
def run(d,out,rx='.'):
    for k,z in sorted(j(d/'index.json').items()):
        if not re.search(rx,k):continue
        for i in range(3):
            f=out/k/(str(i)+'.json')
            if f.exists():
                x=j(f);assert x['source']==z['final']
            else:
                x=scan(d,k,i)
                x['source']=z['final']
                savej(f,x)
            print(k,i,x['count'],len(x.get('hits',[])),len(x.get('curved',[])),x.get('section_1_mm_m',0),x.get('rear_over_1m',0),x.get('front_under_9mm',0),x.get('edges',{}).get('interior_over_1mm',0),flush=True)
if __name__=='__main__':run(*map(P,sys.argv[1:3]),*sys.argv[3:])
