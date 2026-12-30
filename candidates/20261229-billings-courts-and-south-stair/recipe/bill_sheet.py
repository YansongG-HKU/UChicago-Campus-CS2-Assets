"""Density-weighted transfer from the verified material channels of the opaque middle tier."""
from bill_wards import *
from building_parts import store
from tile_fill import Filled
from sharp_shell import sharp
class Wards(Filled):
    density={'ground':.21,'wall':1.08,'stone':1.04,'face':2.95,'wing':1.08,'roof':.72,'steps':1.91,'court':1.09}
    reach={'ground':(.03,.115,.81),'wall':(.395,.945,.55),'wing':(.32,.95,.55),'stone':(.15,.9,.12),
        'face':(.155,.57,.21),'roof':(.18,.54,.75),'steps':(.033,.16,.84),'court':(.33,.96,.65)}
    def passes(self):
        # The 16 dark upper tower panels are 1.10 m behind the ashlar.
        yield (self.pos[:,2]>28.8)&(self.pos[:,2]<38.3)&(abs(self.pos[:,0])>=15.999)&(abs(self.normal[:,2])<.01),.49,1.69,.12
        # Include the stone band and sill that cross the timber panel in the authored source.
        yield (self.part=="face")&(self.normal[:,1]<-.999)&(self.pos[:,1]>-16.82),.56,.83,.10
        yield from super().passes()
def make(d):
    t=outline(d);n=normal(t)
    a,b=t.min(1),t.max(1)
    mid=t.mean(1)
    mask=(np.max(abs(t[:,:,0]),axis=1)<3.10)&(b[:,1]<-16.7)&(b[:,2]<7.96)
    g=(n[:,2]<-.99)&(b[:,2]<.001)
    step=mask&(b[:,2]<.69)&~g
    door=mask&~step&~g
    roof=(n[:,2]>.1)&(a[:,2]>25.)&~mask
    other=~(mask|g|roof)
    ends=other&(abs(mid[:,0])>15.99)&(abs(n[:,1])>.99)
    plan=other&(abs(n[:,0])>.99)&(abs(mid[:,0])>15.99)
    interior=other&(abs(n[:,1])>.99)&(abs(mid[:,0])<15.99)
    remaining=other&~(ends|plan|interior)
    out={k:t[ix] for k,ix in [('ground',g),('roof',roof),('wing',ends),('wall',plan),('court',interior),('stone',remaining),('steps',step),('face',door)] if ix.any()}
    assert sum(map(len,out.values()))==len(t)<=500,len(t)
    return out
def bake(d,source,out,grid=4):
    data=make(d)
    t=store(out,K,data)
    sharp(out,K)
    z=Wards(source,out/'geo',out,K,1024,5)
    z.apply(grid)
if __name__=='__main__':bake(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
