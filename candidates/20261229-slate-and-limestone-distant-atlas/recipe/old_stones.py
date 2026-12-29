"""Keep the measured distant envelope. Give every opaque face its own coverage in a non-stacked atlas."""
from geo import *
from building_parts import Bake,store,soup
from sharp_shell import sharp
from opaque_base import texture
from PIL import Image
from collections import OrderedDict
from planeaudit import test
from edge_class import classify
from visibility import cover
class Masonry(Bake):
    density=dict(lower=.65,walls=1.48,roof=.9,small=1.58,under=.5,foot=.44)
    reach=dict(foot=(.08,.35,.25),under=(.19,.49,.24),walls=(.33,.87,.24),roof=(.33,.98,.15),lower=(.16,.68,.22),small=(.20,.64,.17))

def divide(t):
    n=normal(t);z=t[:,:,2];h=z.min(1);H=z.max(1)
    u=t[:,1]-t[:,0];v=t[:,2]-t[:,0];area=np.linalg.norm(np.cross(u,v),axis=1)*.5
    name=np.where(h<1.0,'lower','walls')
    name=np.where(H>3.,'walls',name)
    name=np.where(n[:,2]>.37,'roof',name)
    name=np.where(n[:,2]<-.5,'under',name)
    name=np.where((area<1.6)&(H>.1),'small',name)
    name=np.where(H<.012,'foot',name)
    return OrderedDict((tag,t[name==tag])for tag in sorted(set(map(str,name))))
def build(d,k,out,scale=5):
    a=readmesh(d,k,2);w=readmesh(d,k,2,'_Win')
    assert len(a.tri)<=500 and not test(a)['same']['count']
    L=tags(a.tri,(.001,))[0]
    assert not set(L)-set(L[a.tri[:,:,2].min(1)<.011])
    for l in [1,2]:
        with Image.open(texture(d,k,l)) as im:
            assert im.mode=='RGB'or (im.mode=='RGBA'and im.getextrema()[3][0]==255)
            if l==2:side=im.width
    t=store(out,k,divide(a.tri));sharp(out,k)
    assert np.array_equal(np.unique(t.reshape(-1,9),axis=0),np.unique(a.tri.reshape(-1,9),axis=0))
    print('width',side,'faces',len(t),'window',classify(soup(t),w)if w else None,flush=True)
    Masonry(d,out/'geo',out,k,side,5 if side==512 else 6).apply(scale)
if __name__=='__main__':
    build(P(sys.argv[1]),key(sys.argv[2]),P(sys.argv[3]),int(sys.argv[4]))
