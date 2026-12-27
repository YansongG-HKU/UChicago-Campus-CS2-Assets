"""Transfer the exact mid-level spandrels to the folded far shell. Retain ground-floor mullions."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/DAngeloLawLibrary'
class Law(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='frames':return 2.1
            if c.key=='fold':return 1.71 if c.norm[1]<-.99 else 1.46
            if c.key=='lobby':return 1.43
            if c.key=='rim' and abs(c.norm[2])>.99:return .55
            if c.key=='plinth' and c.norm[2]<-.99:return .25
            return .97
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        # Sample the actual bright exposed face of the folded vertical
        # fins. Tracing only perpendicular to the glazing hits their sides
        # or the dark backing. Cover the first filtered texel at the fold.
        x,y,z=p.T
        side=(self.part=='fold')&(np.abs(n[:,0])>.90)&(y>-7.495)
        north=(self.part=='fold')&(n[:,1]>.90)
        peak_x=np.round(x/2.8)*2.8
        peak_y=np.round((y+6.05)/2.9)*2.9-6.05
        crest=(side&(abs(y-peak_y)<.112))|(north&(abs(x-peak_x)<.112))
        q=p[crest].copy()
        s=side[crest]
        q[s,1]=peak_y[crest][s]
        q[~s,0]=peak_x[crest][~s]
        D=np.zeros_like(q);D[s,0]=np.sign(q[s,0]);D[~s,1]=1.
        self.trace(crest,q,D,.45,.60,.86,5)
        for key,h,r in [('plinth',.066,.104),('frames',.036,.142),('fold',.34,.53),('pier',.081,.111),
             ('lobby',.23,.36),('return',.06,.21),('rim',.29,.42)]:
            s=self.part==key
            self.trace(s,p[s],n[s],h,r,.033,2)
        super().project()
    def touch(self,role,v):
        if role=='Normal':
            v[~np.isin(self.part,['pier','plinth','return']),:3]=[128,128,255]
        if role=='BaseColor':
            sel=np.isin(self.part,['fold','rim','frames','lobby','return'])&(self.priority<5)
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
    apply(Law,K,root,geo,edits,dest,1024,6,win=1)
