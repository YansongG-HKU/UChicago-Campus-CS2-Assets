"""Project the detailed mullions, north roof lights and entrance to the existing 1024 atlas."""
from logan_compact import *
from building_parts import store
from sharp_shell import sharp
from tile_rgb import Filled
from anchor_faces import fbx
class Arts(Filled):
    density={'foot':.22,'roof':.83,'tower':1.35,'walk':2.3,'stone':1.23,'porch':2.3,'back':1.98}
    reach={'foot':(.046,.13,.90),'roof':(.218,.82,.24),'tower':(.218,.63,.24),
        'walk':(.026,.096,.87),'stone':(.28,.65,.31),'porch':(.038,.21,.75),'back':(.031,.12,.80)}
    def apply(self,grid):
        self.old,self.mid=fbx(self.root,self.key,0)
        self.N=np.load(self.root/'cache'/self.key/(self.old.name+'.npz'))['n'].astype('f8')
        super().apply(grid)
def make(d):
    t=envelope(d);n=normal(t)
    a,b=t.min(1),t.max(1)
    foot=b[:,2]<.001
    walk=(b[:,2]<1.)&~foot
    roof=(n[:,2]>.03)&(a[:,2]>9.98)
    porch=(b[:,2]>=1.)&(b[:,2]<9.1)&(a[:,1]>41.8)
    back=(a[:,2]>27.98)&(b[:,2]<40.52)&(b[:,0]<-2.84)
    roof&=~back
    tower=(b[:,2]>14.2)&~(roof|back)
    rest=~(foot|walk|roof|porch|back|tower)
    parts={k:t[v]for k,v in [('foot',foot),('roof',roof),('tower',tower),('walk',walk),('stone',rest),('porch',porch),('back',back)]if v.any()}
    assert sum(map(len,parts.values()))==len(t)
    return parts
def bake(d,src,out,grid=4):
    t=store(out,K,make(d));sharp(out,K)
    m=Arts(src,out/'geo',out,K,1024,5)
    m.apply(grid)
if __name__=='__main__':bake(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
