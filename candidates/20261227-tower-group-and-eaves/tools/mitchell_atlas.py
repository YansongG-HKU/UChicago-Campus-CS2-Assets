"""Transfer the measured masonry, louvers, doors, tracery and heraldry to the distant tower."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
from mitchell_detail import K,C
from morningside_shell import groups
class Close(Transfer):
    clip=True
    def customatlas(self):
        model=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='grille':return 1.21
            if c.key=='wall':return 1.48
            if c.key.startswith('crown'):return 1.39
            if c.key in ['corner','spire']:return .90
            if c.key in ['slab','pier']:return .84 if abs(c.norm[2])<.9 else .69
            return 1.
        t=Tiles([model],self.s,self.pad,5,density)
        return t.q,t.stat
    def project(self):
        p=self.pos;n=self.normal;part=self.part
        self.alpha=np.full(len(p),255.,float)
        f=part=='wall'
        self.trace(f,p[f],n[f],.399,1.18,.02,3)
        for name,start,depth in [('grille',.064,.13),('window',.023,.13),('pier',.34,.69),('slab',.012,.22),('corner',.15,.34),('spire',.19,.48)]:
            mask=part==name
            self.trace(mask,p[mask],n[mask],start,depth,.01,2)
        c=np.char.startswith(part,'crown')
        self.trace(c,p[c],n[c],.17,.62,.05,2)
        bounds=[]
        for i,g in groups(self.mid).items():
            t=self.mid.tri[g].reshape(-1,3)
            if len(g)==12 and abs(t[:,2].min()-33.81)<.0001 and abs(t[:,2].max()-34.45)<.0001:
                bounds.append((t.min(0),t.max(0)))
        assert len(bounds)==24
        d=33.84-p[c,2]
        for a,b in bounds:
            q=p[c]
            axis=int((b-a)[:2].argmax());other=1-axis
            limit=np.minimum(q[:,axis]-a[axis],b[axis]-q[:,axis])
            d=np.maximum(d,np.minimum(limit,.61-abs(q[:,other]-.5*(a[other]+b[other]))))
        self.alpha[c]=np.clip(127.5+d*1920.,0,255)
        self.cfg['merlons']=len(bounds)
        super().project()
    def touch(self,role,v):
        if role=='BaseColor':
            v[:,3]=self.alpha
            p=self.pos
            shade=1-.185*np.maximum(0,1-abs(p[:,2]-37.296)/.141)*(self.part=='corner')
            shade-=.222*np.maximum(0,1-abs(p[:,2]-36.382)/.146)*(self.part=='spire')
            v[:,:3]=encode(v[:,:3]*shade[:,None])
            sel=np.isin(self.part,['wall','pier','corner','spire','window'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel]);f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*np.pi/5:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.004*f,ray)
                shade+=np.maximum(0.,1.-d/.48)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/23)[:,None])
if __name__=='__main__':apply(Close,K,*map(Path,sys.argv[1:5]),*map(int,sys.argv[5:]),win=None)
