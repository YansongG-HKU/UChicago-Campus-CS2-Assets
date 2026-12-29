"""Project the actual 950 mm fluted elevations, entries, stairs and roof geometry."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/RegensteinLibrary'
class Regenstein(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='wall':return 1.9
            if c.key=='roof':return .82
            if c.key=='foot':return .19
            if c.key in ('frame','steps'):return 1.95
            return 1.0
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        for tag,front,depth in [('frame',.013,.055),('steps',.031,.20),('room',.02,.08),
             ('jamb',.03,.18),('landing',.03,.25),('rise',.32,.8),('wall',.51,1.55),
             ('vent',.09,.26),('foot',.15,.48),('roof',.14,.3)]:
            keep=self.part==tag
            self.trace(keep,p[keep],n[keep],front,depth,.015,2)
        # Entrance jamb, vestibule and glazing use their original positions.
        g=(self.part=='wall')&(p[:,1]>-20.9)&(p[:,1]<-18.2)&(p[:,0]>9.)&(p[:,0]<28.9)
        self.trace(g,p[g],n[g],.25,.60,.018,3)
        super().project()
        # The 85 mm courses are subpixel at the 1k budget. Average
        # coverage in linear light instead of sampling the centre and
        # getting a dark dashed line. Keep the actual return normals.
        from palette import srgb_decode,srgb_encode
        sel=self.part=='wall'
        self.stone=sel
        U=self.body.uv;F=self.body.tri
        jac=np.linalg.solve(U[:,1:]-U[:,:1],F[:,1:]-F[:,:1])[self.f[sel]]/self.s
        p=p[sel];n=n[sel]
        rgb=np.asarray(Image.open(self.src/(self.stem+'_BaseColor.png')))
        base=srgb_decode(sample(rgb,self.mid.sample(self.idx[sel],self.b[sel]),'BaseColor')[:,:3])
        col=np.zeros_like(p);angle=np.zeros_like(p);weight=np.zeros((len(p),1))
        for a,b in [(u,v)for u in [-.35,0.,.35]for v in [-.41,-.21,0.,.21,.41]]:
            start=p+jac[:,0]*a+jac[:,1]*b
            i,d,w=self.mid.cast(start+.53*n,-n)
            keep=(i>=0)&(d<1.59)&((self.mid.n[i]*n).sum(1)>.018)
            C=sample(rgb,self.mid.sample(i[keep],w[keep]),'BaseColor')[:,:3]
            col[keep]+=srgb_decode(C)
            angle[keep]+=self.mid.n[i[keep]]
            weight[keep]+=1
        self.avg=encode(srgb_encode((col+.25*base)/(weight+.25)))
        wframe=framing(self.body,self.body.uv,self.f[sel],self.w[sel],self.smooth)
        direction=unit(angle+.33*(weight+1)*n)
        local=np.einsum('nj,nij->ni',direction,wframe)
        local[:,2]=np.maximum(.46,local[:,2])
        self.bumps=encode(127.5*(1.+unit(local)))
        self.cfg['wall_filter_samples']=int(15*len(p))
    def touch(self,role,v):
        if role=='Normal':
            v[self.part!='roof',:3]=[128,128,255]
            v[self.stone,:3]=self.bumps
        if role=='BaseColor':
            v[self.stone,:3]=self.avg
            sel=np.isin(self.part,['wall','rise','frame','jamb','steps','landing','vent'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel]);f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*2*np.pi/10:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.75)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/23)[:,None])

if __name__=='__main__':
    root,geo,dest,edits=map(Path,sys.argv[1:5])
    apply(Regenstein,K,root,geo,edits,dest,1024,5,win=None)
    moved=Mesh.read(geo/'regwin.npz')
    b,m=fbx(root,K,1,'_Win')
    assert np.array_equal(m.t,moved.t) and np.array_equal(m.uv,moved.uv)
    ref,_=fbx(root,K,2,'_Win');cache=root/'cache'/K
    n=np.load(cache/(b.name+'.npz'))['n'].astype('f8')
    rec=rewrite(ref,cache/(ref.name+'.npz'),dest/'edits'/K/ref.name,moved.p,moved.t,moved.uv,n)
    save(dest/'records'/(K+'-panes.json'),rec)
