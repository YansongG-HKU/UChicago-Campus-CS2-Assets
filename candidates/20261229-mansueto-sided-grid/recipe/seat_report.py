"""Check reimported structural seats, panel crossings, native grade and projected changes."""
from geo import *
from proper_cuts import compare
from grade_witness import xy,shoot,exact,axes
from reveal_study import loose
from planeaudit import test
from full_layers import evidence,row
from uv_match import canonical
from edge_class import classify
from rays import points,samples4

def check_sides(a,N=472,m=16,angles=(1.,7.,23.,51.)):
    # Re-test candidate rays at the very same pixel, in double precision. Retain
    # shared-silhouette depth ties separately, with a 20 micrometre allowance.
    ties=0;count=0;raw=0;obs=[]
    for el in angles:
        for az in np.arange(m)*360./m:
            [p],step,o=project([(a.p,a.t)],az,el,N)
            z,i=raster(p,a.t,N)
            live=i>=0;count+=int(live.sum())
            side=a.n@axes(az,el)[:,2]
            coords=np.argwhere(live&(side[i]<0))
            if len(coords)==0:continue
            raw+=len(coords)
            vertices=p[a.t,:2]
            x0,y0=vertices.min(1).T-1.e-7
            x1,y1=vertices.max(1).T+1.e-7
            for y,x in coords:
                X=x+.5;Y=y+.5
                keep=np.flatnonzero((x0<X)&(y0<Y)&(x1>X)&(y1>Y))
                res=exact(p,a.t[keep],X,Y)
                if not res or res[0]['side']!='back':continue
                if any(q['side']=='front'and res[0]['depth']-q['depth']<=.00002 for q in res):
                    ties+=1;continue
                obs.append([float(az),float(el),int(x),int(y),int(keep[res[0]['face']])])
    return dict(resolution=N,views=m*len(angles),hits=count,raw=raw,edge_ties=ties,backs=len(obs),examples=obs[:12])

def near_window(a,w):
    meta=classify(a,w)
    p,n,_=points(w,samples4())
    f,h,_=a.cast(p+n*.00008,-n);u,b,_=a.cast(p+n*.00008,n)
    return dict(edges=meta,samples=len(p),miss_or_over_1m=int((h>1.).sum()),rear_within_0_3mm=int((h<.0003).sum()),front_under_9mm=int((b<.009).sum()))
def body(d,k,l):
    a=readmesh(d,k,l);w=readmesh(d,k,l,'_Win')
    r=loose(a)[1];z=test(a)
    low,high=bounds(a.tri)
    res=dict(triangles=len(a.tri),bounds_m=np.round([low,high],6).tolist(),off_grade_islands=len(r),off_grade_faces=sum(len(v) for v in r),sides=check_sides(a),planes={n:[s['count'],round(float(s['pairwise_m2']),6)] for n,s in z.items()})
    if w:res['window']=near_window(a,w)
    return res
def verify(before,after,keys=None):
    data={}
    for k in sorted(keys or j(after/'index.json')):
        record={};data[k]=record
        ref=readmesh(before,k,0);lo,hi=bounds(ref.tri)
        q=xy(lo[0]+.001,hi[0]-.001,lo[1]+.001,hi[1]-.001,z=-1.,n=587,m=389)
        for l in range(3):
            old,now=[body(d,k,l)for d in (before,after)]
            pair=record[str(l)]=dict(before=old,after=now)
            a,b=[readmesh(d,k,l)for d in (before,after)]
            g=shoot(b,q,np.array([0,0,1.]),cut=(-.05002,-.04998))
            pair['underside']=g
            w,v=[readmesh(d,k,l,'_Win')for d in (before,after)]
            assert canonical(w.uv)==canonical(v.uv)
            if l!=2 and k!="Columbia/DodgeHall":
                assert np.array_equal(w.tri,v.tri)
                s=pair['cross_section']=compare(a,b,w)
                assert not s['nonplanar']and s['new_length_m']==0.
            print(k,l,old['off_grade_islands'],now['off_grade_islands'],old['sides']['backs'],now['sides']['backs'],now['planes'],g['miss'],g['off_target'],g['wrong_orientation'],now['window']['edges']['interior_over_1mm'],flush=True)
        for name,d in [('baseline',before),('candidate',after)]:
            e=evidence(d,k,N=512,top_N=1536,street=(1.,7.,23.),naz=12)
            record[name]=row(e)
            print(k,name,*[record[name]['mf_full_'+n]for n in ['roof','integral','iou']],flush=True)
    return data
if __name__=='__main__':
    a,b=map(P,sys.argv[1:3]);savej(sys.argv[3],verify(a,b,j(b/'subset.json')))
