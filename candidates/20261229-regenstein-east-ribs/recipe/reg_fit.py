"""Re-align the three high roof lines, holding the measured exterior corrugation proxies."""
from geo import *
from building_parts import soup
from planeaudit import test
from support_scan import clusters
from components import topology
from edge_class import classify
from collections import OrderedDict
from reg_plan import tri,quad,plan,DOORS
import shapely as sh
R='Chicago/RegensteinLibrary'
def planes(a,b):
    t=a.tri.round(4)
    roof=t[40:83]
    assert (normal(roof)[:,2]>.999999).all()
    terraces=plan(b.tri)
    # The lower wall stations stay put. Use the same portico, equipment and stepped plan.
    around=sh.union_all(sh.polygons(roof[:,:,:2]),grid_size=.0001)
    ring=sh.orient_polygons(around)
    xy=sh.get_coordinates(ring.exterior)[:-1]
    r=np.argmin(np.linalg.norm(xy-[42.4776,-58.4254],axis=1));M=np.roll(xy,-r,axis=0)
    assert M.shape==(45,2) and np.linalg.norm(M[18]-[9.0696,50.4784])<.0001
    high=[p for h,p in terraces if h==30.2][0]
    west=[p for h,p in terraces if h==25.8][0]
    Q=M.copy()
    Q[[18,32],0]=high.bounds[2]
    Q[[30,21],0]=high.bounds[0]
    Q[[23,28],0]=west.bounds[2]
    assert np.max(abs(M-Q))<.55001 and (np.linalg.norm(M-Q,axis=1)>.0001).sum()==5
    # Each fold is the actual step between two roof slabs, not the outside flute.
    polys=[(25.73,[Q[23],*M[24:29]]),
            (27.93,[*M[21:24],Q[23],*M[28:31],Q[30],Q[21]]),
            (30.13,[Q[18],*M[18:22],Q[21],Q[30],*M[30:33],Q[32]]),
            (27.93,[*M[2:18],Q[18],Q[32],*M[33:45]]),
            (17.23,[M[44],*M[:3]])]
    solids=[sh.Polygon(v)for h,v in polys]
    assert all(r.is_valid for r in solids)
    assert abs(sum(q.area for q in solids)-around.area)<1.e-6
    assert (sh.union_all(solids,grid_size=.0001)^around).area<1.e-6
    top=np.concatenate([tri(p,h)for (h,u),p in zip(polys,solids)])
    low=[quad(x,y,25.73,27.93)for x,y in [(M[23],Q[23]),(Q[23],Q[28])]]
    cap=[quad(x,y,27.93,30.13)for x,y in [(Q[18],M[18]),(M[21],Q[21]),(Q[21],Q[30]),(Q[30],M[30]),(M[32],Q[32]),(Q[32],Q[18])]]
    walls=np.concatenate(low+cap+[t[202:204]])
    assert len(top)==50 and len(walls)==18,(len(top),len(walls))
    return M,top,walls
def model(d):
    a=asset(d,R,2);b=asset(d,R,1);M,top,walls=planes(a,b)
    t=a.tri.round(4)
    assert len(t)==500
    f=[]
    for (x,X),i in zip(DOORS,[324,350,376]):
        # The 38.5 mm outer return becomes a bevel. Inner reveals and clear openings are untouched.
        q=t[i:i+20].copy();u,v,z=q.transpose(2,0,1)
        assert abs(v+20.4125).max()<.00001 and abs(u.min()-x)<.00001 and abs(u.max()-X)<.00001
        edge=(abs(u-x)<.0001)|(abs(u-X)<.0001)
        assert len(np.unique(q[edge],axis=0))==4
        v[edge]=-20.374
        f.append(q)
    # Trim the landing to the existing front plane and left wall. Return the two notches below the sill.
    land=t[316:324].copy()
    x,y,z=land.transpose(2,0,1)
    y[abs(y+20.358)<.0001]=-20.374
    x[abs(x-8.9)<.0001]=M[32,0]
    room=t[486:496].copy()
    y=room[:,:,1]
    y[(abs(y+20.358)<.0001)&(room[:,:,2]<1.)]=-20.374
    returns=[quad([M[k+2,0],-20.374],[M[k,0],-20.374],0.,.76)for k in (33,37)]
    out=OrderedDict(foot=t[:40],roof=top,wall=t[83:196],rise=walls,vent=t[204:264],steps=t[264:314],
        landing=np.concatenate([land,*returns]),frame=np.vstack(f),jamb=t[402:486],room=np.vstack((room,t[498:500])))
    return out
