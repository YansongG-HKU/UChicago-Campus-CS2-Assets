from cn_shell import *
from plane_clip import chart,triangulate
from section_views import angular
from club_stations import texture_a
import shapely as sh
def a_trim(d,e,l,density=12,num=19):
    a=readmesh(d,K,l,'_Win');g=group(a)
    b=readmesh(e,K,l,'_Win')
    body=readmesh(e,K,l);A=texture_a(e,K,l)
    if A is not None and np.min(A)>127:A=None
    assert np.array_equal(a.t,b.t)
    f=np.where(abs(a.tri-b.tri).max((1,2))>.00001)[0]
    r=[]
    for i in np.unique(g[f]):
        t=a.tri[a.groups[i]]
        n=a.n[i];c=t.mean((0,1));T=chart(t,n)
        def project(u):return sh.union_all(sh.polygons((u-c)@T))
        before=project(t);after=project(b.tri[a.groups[i]])
        assert (after-before).area<.00005
        removed=sh.simplify(sh.set_precision(before-after,.00005),.00015)
        old=c+triangulate(removed)@T.T
        q=angular(body,old,n,A,density,num)
        r.append(dict(panel=int(i),before_m2=round(before.area,7),removed_m2=round(removed.area,7),check=q))
    return r
