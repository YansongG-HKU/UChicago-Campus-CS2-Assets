from rg_flutes import *
from reg_atlas import Regenstein
from sharp_shell import sharp
from building_parts import store
from anchor_faces import shift,fbx
from plane_clip import windows
def move(d,out):
    slabs,v=generate(d)
    t=np.vstack(list(slabs.values()))
    # Keep the measured locations of stair treads, jambs, transoms and ventilators.
    b=soup(t);w=soup(v)
    assert not cross(b,w)[0] and not loose(b)[1]
    assert all(not y['count']for y in test(b).values())
    res={}
    for tag,x in [('_Win',v)]:
        f,m=fbx(d,K,2,tag)
        p=m.p.copy();p[m.t]=x
        assert np.array_equal(p[m.t],x)
        target=out/'edits'/K/f.name
        target.parent.mkdir(exist_ok=True,parents=True)
        res[tag]=shift(f,m,target,p)
    savej(out/'records'/K/'panes.json',res)
    store(out,K,slabs)
    sharp(out,K)
    tr=Regenstein(d,out/'geo',out,K,1024,5)
    tr.unwrap();tr.project();tr.export();tr.report()
if __name__=='__main__':move(*map(P,sys.argv[1:3]))
