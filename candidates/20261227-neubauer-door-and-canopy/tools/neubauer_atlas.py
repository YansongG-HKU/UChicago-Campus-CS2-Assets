"""Neubauer. Transfer the repaired middle tier onto the measured distant shell."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/NeubauerCollegium'
class Neubauer(Transfer):
    clip=True
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            return dict(ground=.28,muntin=4.86,walls=4.02,backing=.42,treads=2.1,rail=1.9,leg=1.6,roof=1.41,parapet=1.97,peaks=1.44,canopy=2.,piers=1.28,jamb=1.84,eaves=1.2,relief=5.7).get(c.key,1.)
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        self.alpha=np.ones(len(p),bool);self.coverage=np.ones(len(p))
        for tag,front,depth in [('backing',.01,.057),('ground',.022,.048),('walls',.27,.596),('treads',.014,.046),('roof',.08,.29),('peaks',.04,.09),('rail',.07,.18),('leg',.04,.089),('parapet',.075,.15),('canopy',.085,.147),('piers',.08,.15),('jamb',.079,.156),('eaves',.126,.26)]:
            mask=self.part==tag
            self.trace(mask,p[mask],n[mask],front,depth,.016,2)
        win=fbx(self.root,K,1,'_Win')[1]
        for tag in ['walls','muntin','relief']:
            a=self.part==tag;pos=p[a];f=n[a]
            grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a]]/self.s
            def traces(q):
                i,d,w=self.mid.cast(q+f*.36,-f)
                m=(i>=0)&(d<.561)&((self.mid.n[i]*f).sum(1)>.004)
                if tag=='muntin':
                    # This sheet is 139 mm in front of the original room
                    # plane. Sample the bevels only, behind the wall trim.
                    i,d,w=self.mid.cast(q+.083*f,-f)
                    j,h,b=win.cast(q+.001*f,-f)
                    m=(i>=0)&(d<.208)&(j>=0)&(abs(h-.14)<.001)&((self.mid.n[i]*f).sum(1)>.033)
                elif tag=='relief':
                    X=q[:,0]-(.36-d)
                    m&=(X< -8.39)&(X> -8.65)&(q[:,2]>.535)
                else:
                    j,h,b=win.cast(q+f*.0002,-f)
                    absent=(j<0)|(abs(h-.2302)>.001)
                    m=absent|(m&(d<.365))
                return i,m,w
            i,m,w=traces(pos)
            hits=m.astype('f8')
            ns=5
            h=range(-ns//2+1,ns//2+1)
            for du,dv in [(x/ns,y/ns)for x in h for y in h if x or y]:
                ii,good,ww=traces(pos+grad[:,0]*du+grad[:,1]*dv)
                use=(~m)&good
                i[use]=ii[use];w[use]=ww[use];m|=good;hits+=good
            self.coverage[a]=np.minimum(1.,(hits/ns**2)**(.58 if tag=='muntin' else .9)*1.028)
            self.alpha[a]=m
            matched=m&(i>=0)
            live=np.where(a)[0][matched]
            self.idx[live]=i[matched];self.b[live]=w[matched];self.priority[live]=3
            self.cfg['cut_'+tag]=dict(opaque=int(np.sum(self.coverage[a]>.5)),texels=len(m))
        # Roof colour projection is limited to the nearest
        # matching cap. Never re-use the ironwork shadow under the roof.
        super().project()
        # Average clay tile sources within the actual pixel footprint
        # to suppress aliasing along the ridge at the distant tier.
        from palette import srgb_decode,srgb_encode
        self.tiles=(self.part=='roof') & (n[:,2]>.19)
        v=self.tiles;P=p[v];N=n[v]
        U=self.body.uv;F=self.body.tri
        jac=np.linalg.solve(U[:,1:]-U[:,:1],F[:,1:]-F[:,:1])[self.f[v]]/self.s
        rgb=np.asarray(Image.open(self.src/(self.stem+'_BaseColor.png')))
        col=np.zeros_like(P)
        wsum=np.zeros((len(P),1))
        for i in np.arange(7):
            for j in np.arange(7):
                y=P+jac[:,0]*(i-3)/7.+jac[:,1]*(j-3)/7.
                idx,d,b=self.mid.cast(y+N*.015,-N)
                good=(idx>=0)&(d<.196)&((self.mid.n[idx]*N).sum(1)>.96)
                sel=sample(rgb,self.mid.sample(idx[good],b[good]),'BaseColor')[:,:3]
                col[good]+=srgb_decode(sel)
                wsum[good]+=1.
        base=srgb_decode(sample(rgb,self.mid.sample(self.idx[v],self.b[v]),'BaseColor')[:,:3])
        self.tile_color=encode(srgb_encode((col+.5*base)/(wsum+.5)))
        self.cfg['roof_subsamples']=int(v.sum()*49)
        self.shade=np.ones(len(p))
        a=np.isin(self.part,['walls','backing','jamb','eaves','canopy','treads','relief'])&self.alpha
        t=blend3(self.mid.tri[self.idx[a]],self.b[a]);f=self.mid.n[self.idx[a]]
        x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
        for r in np.arange(8)*np.pi/4:
            i,d,b=self.mid.cast(t+.003*f,unit(.49*f+np.cos(r)*x+np.sin(r)*y))
            self.shade[a]-=np.maximum(0.,1.-d/.65)/20.
    def touch(self,role,vals):
        if role=='BaseColor':
            vals[self.tiles,:3]=self.tile_color
            vals[:,3]=np.rint(255*self.alpha*self.coverage)
            vals[:,:3]=encode(vals[:,:3]*self.shade[:,None])
            # Fill colours just outside the cutout from each screen,
            # preventing stone-black seams during linear filtering.
            from scipy.spatial import cKDTree
            for name in ['walls','muntin','relief']:
                sel=self.part==name
                if not sel.any():continue
                live=sel&self.alpha;miss=sel&~self.alpha
                if not miss.any()or not live.any():continue
                k=cKDTree(self.pos[live]).query(self.pos[miss])[1]
                vals[miss,:3]=vals[live,:3][k]
        if role=='Normal':
            vals[:,:3]=[128,128,255]
if __name__=='__main__':
    root,geo,dest,edits=map(Path,sys.argv[1:5])
    apply(Neubauer,K,root,geo,edits,dest,1024,4,win=1)
