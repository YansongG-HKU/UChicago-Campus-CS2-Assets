from b_posts import *
from b_plan import plans
from b_base import pyramid,cheeks,crest
from building_parts import planar,store,OrderedDict

import shapely as sh
from planar_screen import check
def triangulated(p,z,sign):
    q=sh.get_parts(sh.constrained_delaunay_triangles(p))
    assert abs(p.area-sum(sh.area(q)))<.00001
    return planar([sh.get_coordinates(s)[:3] for s in q],z,2,sign)
def soffit(a,b):
    # The actual west entry reveal between the stair treads and the upper band.
    area=sh.box(-45.72,-11.2608,-44.87,28.4592)
    low=sh.union(a,area).simplify(.00001)
    aa=(low-b).simplify(.00001);bb=(b-low).simplify(.00001)
    parts=[triangulated(aa,5.6,1),triangulated(bb,5.6,-1)]
    return np.vstack(parts)
def office(t):
    u=t[168:372].copy()
    for s in [178,190]:
        bot=u[s-168:s-166]
        wall=u[s-166:s-156]
        lo,hi=bounds(wall)
        bot[bot[:,:,0]<lo[0],0]=lo[0];bot[bot[:,:,0]>hi[0],0]=hi[0]
        bot[bot[:,:,1]<lo[1],1]=lo[1];bot[bot[:,:,1]>hi[1],1]=hi[1]
    for i in (176,188,200,210,220,230,240,250,260,272,284,296,306,318):
        # Carry the silhouette of the uppermost 80 mm transom into
        # the cap. Do not step out through the next high wall.
        q=u[i-168:i-166]
        for j in [0,1]:
            for side,h in enumerate(bounds(q)):
                if i==240 and j==1 and not side:continue
                q[abs(q[:,:,j]-h[j])<.000001,j]+=(1 if side else -1)*.080
    # Reuse one rectangle where two coplanar offices meet at a full shared edge.
    a=u[232-168:234-168]
    b=u[298-168:300-168]
    assert np.array_equal(a[:,:,:2],b[:,:,:2]) and a[:,:,2].max()==b[:,:,2].min()
    a[a[:,:,2]>14,2]=18.35
    u=np.delete(u,[298-168,299-168],axis=0)
    return u
def make(d):
    f=asset(d,K,2);t=f.tri.round(4)
    assert len(t)==500
    base=sh.union_all(sh.polygons(t[:22,:,:2])).simplify(.00001)
    a=sh.Polygon(t[22:82:2,0,:2]);b=sh.Polygon(t[110:146:2,0,:2])
    assert sh.is_valid(a)and sh.is_valid(b)and a.area>8000 and b.area>7500
    layers=OrderedDict()
    layers['plinth']=pyramid(t,a,base)
    contour,layers['base']=plans(t,(78,46,68))
    layers['court']=t[82:90]
    layers['steps']=t[372:390]
    layers['entry']=cheeks(t)
    layers['transition']=soffit(contour,b)
    layers['second']=t[110:146]
    assert np.array_equal(t[52:54,:,:2],t[136:138,:,:2])
    t[52:54][t[52:54,:,2]>5.,2]=10.2
    layers['second']=np.delete(layers['second'],[26,27],axis=0)
    layers['roof']=t[146:168]
    layers['offices']=office(t)
    layers['floor']=t[402:404]
    layers['columns']=t[404:444]
    layers['ridge']=crest()
    assert sum(map(len,layers.values()))==500
    return layers
