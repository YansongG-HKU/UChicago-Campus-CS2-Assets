"""Build one or more of the three party wall candidates without rescaling their matching placements."""
from oriel import *
from quadrangle import green
def group(root,dest,out,names):
    for name in names:
        if name=='GreenHall':
            b=green(root,dest,1)
        else:b=make(root,name,dest,0)
        b.bake(dest,out);write_lights(b,out)
if __name__=='__main__':group(*map(Path,sys.argv[1:4]),sys.argv[4:])
