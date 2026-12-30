from geo import *
from house_hull import prism,block,unite,extract,soup,test,topology,hull
from plane_clip import windows
import shapely as sh
K=key('InternationalHouse')
NORTH=[96854,96926,97264,97336,97674,97746,98084,98156]
SOUTH=[98854,98890]
def measured(a,i):
    return block(*bounds(a.tri[a.group(i)].round(3)))
def wing(x,y,X,Y,h):return block([x,y,0.],[X,Y,h])
def mass():
    return unite([wing(*p)for p in [(-32,9.5,32,21.5,31),(-10.5,9.5,.5,21.5,41.77),
        (-32,-12.5,-20,9.5,24),(-10,-12.5,0,9.5,27),(20,-12.5,32,9.5,29),
        (-32,-21.5,-20,-12.5,14),(-20,-21.5,20,-12.5,10.4),(20,-21.5,32,-12.5,16)]])
def caps(a):
    t=[a.tri[a.group(i)].round(3)for i in range(32,137,5)]
    assert all(len(x)==8 for x in t)
    return [hull(v)for v in t]
