"""Compare underside projection with and without filtered coverage.
Only the body can support the building. Do not use parallax or glass for support.
"""
from grade_strata import *
from club_stations import opaque,texture_a
def alpha_grade(d,k,W=913,H=681):
    ms=[readmesh(d,k,l)for l in range(3)]
    lo,hi=bounds(np.vstack([m.p for m in ms]));pitch=(hi-lo)[:2]/[W,H]
    p=xy(lo[0],hi[0],lo[1],hi[1],z=float(lo[2]-1.),n=W,m=H)
    def size(x):return round(float(np.sum(x)*np.prod(pitch)),6)
    measures={};rays={}
    for l,m in enumerate(ms):
        A=texture_a(d,k,l)
        f,h=opaque(m,A,p,[0.,0.,1.],float(hi[2]-lo[2]+5.),side=False)
        hit=f>=0
        z=h+lo[2]-1.
        toe=hit&(z<=.002)
        measures[str(l)]=dict(plan_m2=size(hit),grade_m2=size(toe),open_below_m2=size(hit&(m.n[f,2]>.001)))
        rays[l]=hit,toe,z
    for l,t in [(0,1),(1,2),(0,2)]:
        a,u,v=rays[l];b,x,y=rays[t]
        common=a&b
        err=np.where(common,v,0.)-np.where(common,y,0.)
        measures[str(l)+str(t)]=dict(lost_m2=size(a&~b),new_m2=size(b&~a),lost_contact_m2=size(u&~x),new_contact_m2=size(x&~u),
                            absolute_60mm_m2=size(abs(err)>.06001),absolute_1m_m2=size(abs(err)>1.00001))
    return measures
if __name__=='__main__':
 for s in sys.argv[2:]:print(s,alpha_grade(P(s),key(sys.argv[1])))
