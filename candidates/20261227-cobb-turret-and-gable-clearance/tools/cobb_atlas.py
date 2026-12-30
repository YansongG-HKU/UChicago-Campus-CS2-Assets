"""Cobb Lecture Hall. Project the original mid-tier exterior onto the compact shell.
Use separate cuts for stone openings and tracery at the measured room placements."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
K='Chicago/CobbLectureHall'
class Cobb(Transfer):
    clip=True
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            return dict(ground=.26,main=.73,stone=3.76,backs=.43,gables=1.55,seat=.63,hip=1.56,shaft=1.66,spire=1.38,
              gate=1.84,cone=1.17,flight=2.43,flue=1.19,deck=.75,peak=1.31,entry=5.99,sash=3.67,lights=3.06,turret=3.91).get(c.key,1.)
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        self.alpha=np.ones(len(p),bool);self.coverage=np.ones(len(p))
        for tag,front,depth in [('main',.024,.047),('gables',.033,.123),('hip',.119,.235),('shaft',.012,.033),
           ('backs',.023,.042),('stone',.545,.997),('ground',.015,.044),('gate',.236,.434),('flue',.176,.325),
           ('peak',.055,.144),('spire',.21,.439),('cone',.29,.551),('seat',.014,.095),('deck',.467,.985),('flight',.031,.053)]:
            mask=self.part==tag
            self.trace(mask,p[mask],n[mask],front,depth,.023,2)
        win=fbx(self.root,K,1,'_Win')[1]
        for tag in ['stone','entry','sash','lights','turret']:
            a=self.part==tag;pos=p[a]
            f=np.rint(n[a])
            grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a]]/self.s
            def traces(q):
                i,d,w=self.mid.cast(q+f*.69,-f)
                ok=(i>=0)&(d<1.22)&((self.mid.n[i]*f).sum(1)>.005)
                X,Y,Z=(q+(.69-np.minimum(d,3.))[:,None]*f).T
                x=abs(X);y=abs(Y)
                if tag=='stone':
                    b,g,bary=win.cast(q+f*.69,-f)
                    cut=(b>=0)&(g<1.287)&(g>.63)
                    # The opaque sheet covers every point except existing
                    # wing lights, lower outer turret lights and returns.
                    ok=(~cut)|(ok&(d<g-.002))
                elif tag=='entry':
                    ok&=(x>15.009)&(x<16.008)&(y<4.91)&(Z>.608)
                    ok&=(abs(Y)<4.24)|((abs(Y)<4.8)&(X>15.)&(Z>5.))
                elif tag=='sash':
                    ok&=np.where(Z>17.61,(x>11.594)&(x<11.89),(x>11.007)&(x<11.477))
                    ok&=np.where(Z>17.61,abs(self.mid.n[i,2])<.805,True)
                elif tag=='lights':
                    ok&=np.where(abs(f[:,0])>.8,(x>15.561)&(x<15.91),(y>30.583)&(y<30.90))
                    ok&=(Z>17.88)
                else:
                    ok&=(x>16.029)&(x<16.335)
                return i,ok,w
            i,m,w=traces(pos);hits=m.astype('f8')
            ns=5
            for du,dv in [(x/ns,y/ns)for x in range(-2,3)for y in range(-2,3) if x or y]:
                ii,good,ww=traces(pos+grad[:,0]*du+grad[:,1]*dv)
                use=(~m)&good
                i[use]=ii[use];w[use]=ww[use];m|=good;hits+=good
            self.coverage[a]=np.minimum(1.,(hits/ns**2)**(.91 if tag=='stone' else .68)*1.027)
            self.alpha[a]=m
            valid=m&(i>=0)
            live=np.where(a)[0][valid]
            self.idx[live]=i[valid];self.b[live]=w[valid];self.priority[live]=3
            self.cfg['cut_'+tag]=dict(opaque=int(np.sum(self.coverage[a]>.5)),texels=len(m))
        # Roof colour projection is limited to the nearest
        # matching cap. Never re-use the ironwork shadow under the roof.
        super().project()
        # Average roof tile sources within the actual pixel footprint
        # to suppress aliasing along the ridge at the distant tier.
        from palette import srgb_decode,srgb_encode
        self.tiles=np.isin(self.part,['gables','hip','cone','spire']) & (n[:,2]>.19)
        v=self.tiles;P=p[v];N=n[v]
        U=self.body.uv;F=self.body.tri
        jac=np.linalg.solve(U[:,1:]-U[:,:1],F[:,1:]-F[:,:1])[self.f[v]]/self.s
        rgb=np.asarray(Image.open(self.src/(self.stem+'_BaseColor.png')))
        col=np.zeros_like(P)
        wsum=np.zeros((len(P),1))
        for i in np.arange(7):
            for j in np.arange(7):
                y=P+jac[:,0]*(i-3)/7.+jac[:,1]*(j-3)/7.
                idx,d,b=self.mid.cast(y+N*.065,-N)
                good=(idx>=0)&(d<.689)&((self.mid.n[idx]*N).sum(1)>.96)
                sel=sample(rgb,self.mid.sample(idx[good],b[good]),'BaseColor')[:,:3]
                col[good]+=srgb_decode(sel)
                wsum[good]+=1.
        base=srgb_decode(sample(rgb,self.mid.sample(self.idx[v],self.b[v]),'BaseColor')[:,:3])
        # Continue a measured, parallel roof sample across the narrow
        # misses at the ridge and under a merged spire. No wall colours.
        from scipy.spatial import cKDTree
        for tag in ['hip','gables','cone','spire']:
            here=self.part[v]==tag
            weak=here&(wsum[:,0]<6);good=here&(wsum[:,0]>16)
            if not weak.any() or not good.any():continue
            near=cKDTree(P[good]).query(P[weak],min(5,int(good.sum())))[1]
            value=(col[good]/wsum[good])[near].mean(axis=1)
            col[weak]+=value*18
            wsum[weak]+=18.
            self.cfg['extended_'+tag]=int(weak.sum())
        self.tile_color=encode(srgb_encode((col+.5*base)/(wsum+.5)))
        self.cfg['roof_subsamples']=int(v.sum()*49)
        self.shade=np.ones(len(p))
        a=np.isin(self.part,['stone','entry','sash','lights','turret','shaft','flight','main','gables'])&self.alpha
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
            for name in ['stone','entry','sash','lights','turret']:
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
    apply(Cobb,K,root,geo,edits,dest,1024,4,win=1)
