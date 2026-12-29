from geo import *
import planeaudit,chart_partition,planar_owner
from building_parts import soup
def raw(d,k,l,out,cap=None):
    # Evaluate the original double precision FBX access vertices separately from the reimport.
    old=planar_owner.readmesh
    def source(root,unit,level):
        a=asset(root,unit,level)
        return soup(a.tri)
    try:
        planar_owner.readmesh=source
        assert not (d/'planes'/(k+str(l)+'.json')).is_file()
        return chart_partition.refine(d,k,l,out,cap)
    finally:planar_owner.readmesh=old
if __name__=='__main__':
    for l in (1,0):raw(P(sys.argv[1]),key(sys.argv[3]),l,P(sys.argv[2]))
