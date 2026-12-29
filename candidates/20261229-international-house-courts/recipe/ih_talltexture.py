"""Reproject the visible window pattern, coping and both courtyard elevations to the existing far resolution."""
from ih_tall import *
from building_parts import store
from sharp_shell import sharp
from tile_fill import Filled
from anchor_faces import fbx
class House(Filled):
    density={'foot':.32,'top':.85,'tower':1.2,'court':1.2,'other':1.45,'cap':1.1,'steps':1.45,'stone':1.25}
    reach={'foot':(.03,.13,.96),'top':(.18,.60,.5),'tower':(.26,1.1,.35),'court':(.32,1.,.4),
           'other':(.29,1.,.50),'cap':(.26,.74,.2),'steps':(.55,1.25,.5),'stone':(.24,.89,.5)}
    def apply(self,grid):
        self.old,self.mid=fbx(self.root,self.key,0)
        self.N=np.load(self.root/'cache'/self.key/(self.old.name+'.npz'))['n'].astype('f8')
        super().apply(grid)
def make(d):
    t=shape(d);n=normal(t);a,b=t.min(1),t.max(1)
    foot=b[:,2]<.001
    top=(n[:,2]>.35)&(a[:,2]>9.)
    tower=(a[:,2]>30.8)&~top
    cap=(a[:,2]>10.32)&~(top|tower)
    steps=(a[:,1]<-21.45)&(n[:,1]<-.9)&~(tower|top|cap|foot)
    court=((b[:,0]<=20.02)&(a[:,0]>=-20.02)&(a[:,1]>=-12.52)&(b[:,1]<=9.52))&~(foot|top|tower|cap|steps)
    other=~(foot|top|tower|cap|steps|court)
    parts={k:t[v]for k,v in [('foot',foot),('top',top),('tower',tower),('court',court),('other',other),('cap',cap),('steps',steps)]if v.any()}
    assert sum(map(len,parts.values()))==len(t)
    return parts
def bake(d,src,out,grid=4):
    store(out,K,make(d));sharp(out,K)
    m=House(src,out/'geo',out,K,1024,5)
    m.apply(grid)
if __name__=='__main__':bake(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
