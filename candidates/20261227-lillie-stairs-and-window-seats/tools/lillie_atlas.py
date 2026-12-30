"""Bake mid-distance masonry, three curved hoods and the projecting oriel."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
from lillie_shell import K
class House(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='wall':return 1.55 if abs(c.norm[2])<.75 else (.75 if c.norm[2]>0 else .5)
            if c.key=='door':return 1.66 if c.norm[1]>.9 else 1.15
            if c.key in ('frame','stairs','side'):return 1.11
            return .95
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        for part,out,dep in [('wall',.315,.8),('door',.327,.87),('frame',.095,.26),
                         ('side',.065,.36),('stairs',.043,.38),('slope',.07,.233),('landing',.047,.168),('flight',.24,.50),
                         ('crest',.112,.38),('stack',.054,.178)]:
            sel=self.part==part
            self.trace(sel,p[sel],n[sel],out,dep,.02,2)
        super().project()
        # For the narrow projected iron slope a few edge rays can see the
        # brickwork behind it. Keep them in the same iron sample set.
        for name in ('flight','landing'):
            mask=self.part==name
            h=blend3(self.mid.tri[self.idx[mask]],self.b[mask])
            good=(h[:,0]>10.27)&(abs(h[:,1]+.125)<1.55)
            ix=np.flatnonzero(mask)
            from scipy.spatial import cKDTree
            donor=ix[good][cKDTree(h[good]).query(p[mask][~good])[1]]
            self.idx[ix[~good]]=self.idx[donor];self.b[ix[~good]]=self.b[donor]
            self.cfg[name+'_reprojected']=len(donor)
    def touch(self,role,v):
        if role=='BaseColor':
            sel=np.isin(self.part,['wall','door','frame','stack','crest','side','stairs'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel]);f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*np.pi/5:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.47)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/24)[:,None])
if __name__=='__main__':
    root,geo,dest=map(Path,sys.argv[1:4])
    edits=Path(sys.argv[4]) if len(sys.argv)>4 else None
    apply(House,K,root,geo,edits,dest,1024,6,win=None)
