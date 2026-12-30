"""Project the detailed middle material onto the compact Swift shell. Preserve dynamic pane UVs."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/SwiftHall'
class Swift(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='wall':return 1.53
            if c.key in ('bay','porch','lintel'):return 1.36
            if c.key=='tiles':return 1.08
            if c.key in ('eave','steps','base'):return .72
            return .94
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        for role,o,d in [('wall',.535,1.05),('base',.29,.73),('eave',.23,.89),('tiles',.22,.52),
                         ('steps',.034,.19),('attic',.68,.98),('bay',.22,.43),('porch',.59,1.2),
                         ('lintel',.21,.47),('stack',.21,.345),('tower',.19,.59),('buttress',.27,.67)]:
            sel=self.part==role
            self.trace(sel,p[sel],n[sel],o,d,.01,1)
        door=(self.part=='wall')&(n[:,1]>.99)&(abs(p[:,0]-1.005)<2.91)&(p[:,2]<6.6)
        self.trace(door,p[door],n[door],1.133,1.96,.02,3)
        super().project()
    def touch(self,role,v):
        if role=='Normal':
            v[np.isin(self.part,['wall','attic','tower','bay','porch']),:3]=[128,128,255]
        if role=='BaseColor':
            sel=np.isin(self.part,['wall','attic','tiles','porch','tower','bay'])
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
    apply(Swift,K,root,geo,edits,dest,1024,6,win=1)
