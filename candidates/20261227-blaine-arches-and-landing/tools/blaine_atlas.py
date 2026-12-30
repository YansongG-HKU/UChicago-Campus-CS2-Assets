"""Project Blaine Hall's original mid-tier stone, pitched roofs and tracery
to a single atlas. Leave the room windows in the independent _Win mesh."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles,area2
from types import SimpleNamespace
K='Chicago/BlaineHall'
class Blaine(Transfer):
    clip=True
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            return dict(screen=4.32,steps=2.33,roof=1.60,seat=.65,stone=1.99,rim=1.81,cone=1.8,
                        grade=.35,backs=6.6,tracery=6.1,transom=6.36,band=4.1,finial=1.7,dormer=1.89,sides=1.62,small=2.).get(c.key,1.)
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        self.alpha=np.ones(len(p),bool)
        self.coverage=np.ones(len(p))
        for tag,front,depth in [('seat',.01,.06),('grade',.035,.067),('screen',.325,.593),('steps',.011,.036),
                ('stone',.24,.49),('rim',.23,.43),('cone',.073,.13),
                ('finial',.33,.66),('sides',.249,.45),('dormer',.24,.45),('small',.17,.41),('roof',.055,.236)]:
            mask=self.part==tag
            self.trace(mask,p[mask],n[mask],front,depth,.016,2)
        # In the original the sash is inset 230 mm. Stop short of
        # the backing and use only the original masonry and returns.
        a=(self.part=='screen')&(p[:,2]>.67)&(p[:,2]<15.53)
        pos=p[a];f=n[a]
        grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a]]/self.s
        def traces(q):
            i,d,w=self.mid.cast(q+f*.36,-f)
            m=(i>=0)&(d<.561)&((self.mid.n[i]*f).sum(1)>.004)
            # The three solid doors sit 23 cm behind the front, at the
            # same depth as the light above. Retain their wood panels.
            m|=(abs(q[:,0])<5.41)&(q[:,1]<-18.61)&(q[:,2]<5.05)&(i>=0)&(d<.599)
            return i,m,w
        i,m,w=traces(pos)
        hits=m.astype('f8')
        for du,dv in [(x/3,y/3)for x in [-1,0,1]for y in [-1,0,1]if x or y]:
            ii,good,ww=traces(pos+grad[:,0]*du+grad[:,1]*dv)
            pick=(~m)&good
            i[pick]=ii[pick];w[pick]=ww[pick]
            m|=good;hits+=good
        self.coverage[a]=np.minimum(1.,(hits/9.)**.77*1.06)
        # Keep window crosses when narrower than a texel. At each of
        # the three portals, prioritize the actual vertical or horizontal
        # strip if an under-sampled centre has landed on wood behind it.
        for dx,dz in [(u/6.,v/6.)for u,v in [(2,0),(-2,0),(0,2),(0,-2)]]:
            ii,good,ww=traces(pos+grad[:,0]*dx+grad[:,1]*dz)
            use=good&(self.mid.tri[ii,:,1].mean(1)<-18.47)&(self.mid.tri[i,:,1].mean(1)>-18.46)
            use&=(abs(pos[:,0])<5.45)&(pos[:,1]<-18.61)&(pos[:,2]<4.11)
            i[use]=ii[use];w[use]=ww[use]
        self.alpha[a]=m
        live=np.where(a)[0][m]
        self.idx[live]=i[m];self.b[live]=w[m];self.priority[live]=3
        self.cfg['cut_screen']=dict(opaque=int(np.sum(self.coverage[a]>.5)),texels=len(m))
        # Preserve the measured crossbars on the 18 outward tower
        # lights, the arched gable, wing ends and three dormer rows.
        for tag in ['tracery','transom','band','backs']:
            a=self.part==tag;pos=p[a]
            f=n[a].copy();f[:,2]=0.;f=unit(f)
            grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a]]/self.s
            def first(q):
                i,d,w=self.mid.cast(q+.56*f,-f)
                X,Y,Z=(q+(.56-np.minimum(d,2.))[:,None]*f).T
                m=(i>=0)&(d<1.5)&((self.mid.n[i]*f).sum(1)>.003)
                if tag=='backs':
                    end=abs(q[:,0])>32.
                    centres=np.array([13.85,21.25,28.65])
                    m&=np.where(end, (Z>23.29)&(abs(abs(X)-35.)<.252),
                                     (Z>20.69)&(np.min(abs(abs(X[:,None])-centres),axis=1)<.252))
                elif tag=='tracery':
                    radius=(X-np.sign(q[:,0])*7.35)*f[:,0]+(Y+17.725)*f[:,1]
                    m&=(radius>1.57)&(radius<1.81)&(Z<15.)&(Z>.83)
                elif tag=='transom':
                    m&=np.where(Y<0.,Y<-18.772,Y>19.526)
                    m&=np.where(abs(X)<4.,(Z>18.35)&(Z<23.91),(Z>17.23)&((Z<20.56)|((Z>23.19)&(abs(abs(X)-35.)<.26)&(Z<24.58))))
                else:
                    side=abs(f[:,0])>.8
                    small=abs(q[:,1])<16.91
                    m&=np.where(side,(abs(X)>40.562)&(abs(X)<40.898)&(Z>16.)&(Z<17.239),
                          np.where(small,(Y< -16.382)&(Y>-16.68)&(abs(X)>9.39)&(Z>17.285)&(Z<18.48),
                         (Y<-17.132)&(Y>-17.438)&(abs(X)>12.32)&(((Z<17.154)&(Z>15.85))|((Z>20.53)&(Z<21.98)&(np.min(abs(abs(X[:,None])-[13.85,21.25,28.65]),1)<.26)))))
                return i,m,w
            i,m,w=first(pos)
            hits=m.astype('f8')
            for du,dv in [(x/5,y/5)for x in range(-2,3)for y in range(-2,3) if x or y]:
                ii,good,ww=first(pos+grad[:,0]*du+grad[:,1]*dv)
                take=(~m)&good
                i[take]=ii[take];w[take]=ww[take];m|=good;hits+=good
            self.coverage[a]=np.minimum(1.,(hits/25.)**.63*1.13)
            self.alpha[a]=m
            live=np.where(a)[0][m]
            self.idx[live]=i[m];self.b[live]=w[m];self.priority[live]=3
            self.cfg['cut_'+tag]=dict(opaque=int(np.sum(self.coverage[a]>.5)),texels=len(m))
        # Roof colour projection is limited to the nearest
        # matching cap. Never re-use the ironwork shadow under the roof.
        super().project()
        # Average clay tile sources within the actual pixel footprint
        # to suppress aliasing along the ridge at the distant tier.
        from palette import srgb_decode,srgb_encode
        self.tiles=np.isin(self.part,['roof','dormer','sides','small','cone']) & (n[:,2]>.19)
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
        a=np.isin(self.part,['screen','seat','steps','rim','dormer','sides','small','stone'])&self.alpha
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
            for name in ['screen','tracery','transom','band','backs']:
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
    apply(Blaine,K,root,geo,edits,dest,1024,5,win=None)
