"""Preserve the 16 basement grilles and the high tracery via the existing
middle mesh. The alpha channel encodes first-hit relief, not the glass."""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles,area2
from types import SimpleNamespace
K='Chicago/BartlettHall'
class Bartlett(Transfer):
    clip=True
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            return dict(screen=3.45,front=4.6,end=4.5,steps=1.95,porch=1.85,annex=1.85,bars=2.22,
                        ridge=.64,octagon=2.6,walls=.96,roof=1.48,seat=1.5,toe=.4,wing=1.41,pier=1.2).get(c.key,1.0)
        # Retain one sample on every transverse rib. The last two
        # charts have origins at texel centres, 20 pixels per phase.
        assert self.s==1024 and list(body.m)[-1]=='bars'
        del body.m['bars']
        t=Tiles([body],960,self.pad,4,density)
        p=self.body.tri[-4:]
        i=np.arange(len(p))[:,None]
        q=np.stack([32.5+960.*(p[:,:,1]+28.7)/60.25,969.5+30*(i>=2)+16*(abs(p[:,:,0])-.0225)/1.4705],axis=2)
        mirror=area2(q)<0
        q[mirror,:,0]=1025-q[mirror,:,0]
        assert (area2(q)>0).all()
        out=np.concatenate([t.q*960.,q])/1024.
        t.stat['full_atlas_px']=1024
        t.stat['rib_pitch_px']=20
        return out,t.stat
    def project(self):
        p,n=self.pos,self.normal
        self.alpha=np.ones(len(p),bool)
        self.coverage=np.ones(len(p))
        for tag,front,depth in [('steps',.013,.055),('porch',.14,.42),('annex',.13,.39),('ridge',.04,.125),
                ('wing',.09,.155),('gable',.026,.14),('pier',.62,1.12),('cornice',.03,.15),
                ('octagon',.46,.73),('seat',.035,.12),('toe',.12,.22),('belt',.035,.12),
                ('eave',.042,.14),('roof',.05,.135),('walls',.006,.095)]:
            mask=self.part==tag
            self.trace(mask,p[mask],n[mask],front,depth,.018,2)
        # Material the negative areas using the nearest exposed rim.
        # The measured transverse bays are 1/48 of the full ridge length.
        a=(self.part=='bars')
        if a.any():
            t=p[a].copy()
            dy=(31.55+28.7)/48.
            y=-28.7+dy*np.round((t[:,1]+28.7)/dy)
            grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a],:,1]/self.s
            tol=np.maximum(.0215,.59*np.linalg.norm(grad,axis=1))
            self.alpha[a]=(abs(y-t[:,1])<tol)|(t[:,1]<-28.62)|(t[:,1]>31.47)
            self.cfg['crossbars']={'opaque':int(self.alpha[a].sum()),'texels':int(a.sum()),'half_width_m':np.percentile(tol,[0,50,100]).tolist()}
            t[:,1]=np.clip(y,-28.66,31.51)
            self.trace(a,t,n[a],.05,.135,.02,3)
        for tag in ['screen','front','end','octagon']:
            a=self.part==tag
            if tag=='octagon':a&=p[:,2]>22.209
            if not a.any():continue
            f=n[a];pos=p[a]
            i,d,w=self.mid.cast(pos+f*.61,-f)
            Q=pos+(.61-np.minimum(d,2.))[:,None]*f
            m=(i>=0)&(d<1.1)&((self.mid.n[i]*f).sum(1)>.004)
            x,y,z=Q.T;x=abs(x)
            if tag=='screen':m&=(x>12.219)&(x<12.713)&((y<-5.21)|(y>8.13))
            if tag=='front':m&=(x>13.901)&(x<14.69)
            if tag=='end':m&=np.where(y<0.,y< -29.114,y>31.963)
            if tag=='octagon':m&=(d<.865)
            # Integrate the actual cutout over a small footprint. Keep
            # sub-pixel tracery alive without dilating opaque stone.
            grad=np.linalg.solve(self.body.uv[:,1:]-self.body.uv[:,:1],self.body.tri[:,1:]-self.body.tri[:,:1])[self.f[a]]/self.s
            hits=m.astype('f8')
            for du,dv in [(x/3,y/3) for x in [-1,0,1]for y in [-1,0,1] if x or y]:
                r=pos+grad[:,0]*du+grad[:,1]*dv
                ii,dd,ww=self.mid.cast(r+f*.61,-f)
                Q=r+(.61-np.minimum(dd,2.))[:,None]*f
                good=(ii>=0)&(dd<1.1)&((self.mid.n[ii]*f).sum(1)>.004)
                x,y,z=Q.T;x=abs(x)
                if tag=='screen':good&=(x>12.219)&(x<12.713)&((y<-5.21)|(y>8.13))
                if tag=='front':good&=(x>13.901)&(x<14.69)
                if tag=='end':good&=np.where(y<0.,y< -29.114,y>31.963)
                if tag=='octagon':good&=(dd<.865)
                pick=(~m)&good
                i[pick]=ii[pick];w[pick]=ww[pick]
                m|=good;hits+=good
            self.coverage[a]=np.minimum(1.,(hits/9.)**.58*1.12)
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
        self.tiles=(self.part=='roof') & (abs(p[:,0])>1.6)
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
                good=(idx>=0)&(d<.05)&((self.mid.n[idx]*N).sum(1)>.96)
                sel=sample(rgb,self.mid.sample(idx[good],b[good]),'BaseColor')[:,:3]
                col[good]+=srgb_decode(sel)
                wsum[good]+=1.
        base=srgb_decode(sample(rgb,self.mid.sample(self.idx[v],self.b[v]),'BaseColor')[:,:3])
        self.tile_color=encode(srgb_encode((col+.5*base)/(wsum+.5)))
        self.cfg['roof_subsamples']=int(v.sum()*49)
        self.shade=np.ones(len(p))
        a=np.isin(self.part,['pier','octagon','screen','end','front','wing','walls','porch','annex','steps','seat'])&self.alpha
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
            for name in ['screen','front','bars','end','octagon']:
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
    apply(Bartlett,K,root,geo,edits,dest,1024,5,win=None)
