"""Capture the actual near mullions, rails and glazing at each distant texel."""
from jc_outer import *
from building_parts import Bake,store
from sharp_shell import sharp
from far_filter import Filtered
from PIL import Image
class Library(Filtered,Bake):
    density={'foot':.16,'treads':1.1,'soffit':.48,'wall':1.63,'entry':1.98,'roof':.73,'bar':1.4,'skylight':2.52,'equipment':1.29,'rails':1.17}
    reach={'foot':(.06,.18,.2),'treads':(.05,.22,.25),'wall':(.35,1.25,.15),'entry':(.38,1.37,.12),
        'soffit':(.12,.48,.22),'roof':(.22,.62,.03),'equipment':(.28,.71,.08),'bar':(.06,.26,.2),'skylight':(.125,.52,.12),'rails':(.02,.12,.18)}
    def attach(self):
        a=readmesh(self.root,C,0);g=readmesh(self.root,C,0,'_Gls')
        self.body_count=len(a.t)
        self.mid=Mesh(np.vstack([a.p,g.p]),np.vstack([a.t,g.t+len(a.p)]),np.vstack([a.uv,g.uv]))
        self.N=flat(self.mid.tri)
        self.glass_samples=0
        self.oldglass={}
        for f in self.src.glob(self.stem+'_LOD2_*.png'):
            with Image.open(f)as im:
                self.oldglass[f.stem.split('_')[-1]]=np.array(im)[40,2].tolist()
        assert self.oldglass['BaseColor']==[40,61,75,255] and self.oldglass['MaskMap']==[0,0,0,180]
        self.cfg['source_glass_texel']=self.oldglass
    def filtered_samples(self,x,role,ti,tu):
        pick=ti>=self.body_count
        x[pick]=self.oldglass[role][:x.shape[1]]
        if role=='BaseColor':self.glass_samples+=int(pick.sum())
    def report(self):
        self.cfg['glass_samples']=self.glass_samples
        assert self.glass_samples>0
        super().report()
def bake(d,out,side=1024,grid=4):
    tri=store(out,C,far(d))
    sharp(out,C)
    m=soup(tri);tests=test(m)
    assert not tests['same']['count']and not tests['opposed']['count'] and not clusters(tri,(.001,))[0]['above']
    atlas=Library(d,out/'geo',out,C,side,6)
    atlas.attach()
    atlas.apply(grid)
