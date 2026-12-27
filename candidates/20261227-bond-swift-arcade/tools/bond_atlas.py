"""Transfer mid glass, stone, door and coloured leading to a unique compact atlas."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/BondChapel'
class Chapel(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='nave':return 1.44 if abs(c.norm[2])<.35 else .93
            if c.key=='gable':return 1.08
            if c.key in ('foot','eave'):return .66
            return .92
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        for role,o,d in [('nave',.264,1.),('foot',.056,.19),('eave',.18,.54),('pier',.25,.59),
                         ('stairs',.034,.09),('vestry',.17,.5),('post',.13,.338),('gable',.21,.62),
                         ('spire',.21,.51),('top',.045,.12)]:
            sel=self.part==role
            self.trace(sel,p[sel],n[sel],o,d,.01,1)
        door=(self.part=='nave')&(n[:,0]>.99)&(abs(p[:,1]+14.105)<2.06)&(p[:,2]<5.52)
        self.trace(door,p[door],n[door],.81,1.31,.02,3)
        super().project()
    def touch(self,role,v):
        if role=='Normal':
            v[np.isin(self.part,['nave','spire']),:3]=[128,128,255]
        if role=='BaseColor':
            sel=np.isin(self.part,['nave','pier','foot','gable'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel]);f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*2*np.pi/10:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.40)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/26)[:,None])

if __name__=='__main__':
    root,geo,dest,edits=map(Path,sys.argv[1:5])
    apply(Chapel,K,root,geo,edits,dest,1024,6,win=None)
