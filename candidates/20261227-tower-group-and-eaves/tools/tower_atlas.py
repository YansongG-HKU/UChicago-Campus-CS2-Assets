"""Compact atlas, original level-1 appearance, mortar and tracery sampled from the matched source."""
from mid_surface import *
from morningside_transfer import apply
from types import SimpleNamespace
from panelatlas import Tiles
from morningside_shell import groups
from mitchell_check import names
import shutil
class Companion(Transfer):
    clip=True
    def customatlas(self):
        pieces={}
        for name in dict.fromkeys(self.names):
            t=self.body.tri[self.names==name]
            # Each thin strip gets its own UV region including real gutter.
            if name in ('grille','sill'):
                assert len(t)%2==0
                for j in range(0,len(t),2):pieces[name+str(j)]=(name,t[j:j+2])
            else:pieces[name]=(name,t)
        def density(c):
            if c.key in ('wall','entry'):return 1.23 if c.norm[2]>-.98 else .46
            if c.key.startswith('battlement'):return 1.44
            if c.mat in ('grille','sill'):return .44
            if c.mat in ('stack','spike','pier'):return .74
            return 1.
        t=Tiles([SimpleNamespace(m=pieces)],self.s,self.pad,5,density)
        return t.q,t.stat
    def project(self):
        P=self.pos;N=self.normal;label=self.part
        self.alpha=np.full(len(P),255.)
        points=groups(self.mid)
        merlons=[];frames=[];horizontal=[]
        for i,g in points.items():
            t=self.mid.tri[g].reshape(-1,3);a,b=t.min(0),t.max(0);d=b-a
            if len(g)!=12:continue
            if abs(d[2]-.64)<.0002 and abs(min(d[:2])-.48)<.0002:
                merlons.append((a,b))
            if abs(d[2]-.12)<.0002 and abs(min(d[:2])-.12)<.0002:
                frames.append(g)
            if abs(d[2]-.23)<.0002 and abs(min(d[:2])-.23)<.0002:
                horizontal.append(g)
        self.cfg['battlements']=len(merlons)
        self.pick=[]
        for name,items in [('grille',frames),('sill',horizontal)]:
            ids=np.unique(np.concatenate(items))
            t=ids[(abs(self.mid.n[ids,2])<.05)&(self.mid.area[ids]>.04)]
            self.pick.append((name,t))
        for name,offset,limit in [('wall',.35,1.065),('entry',.31,1.11),('roof',.083,.42),('pier',.438,.852),
                 ('gable',.061,.452),('stack',.012,.096),('coping',.105,.62),('merlon',.012,.15),('parapet',.18,.41),('ridge',.018,.21),('spike',.173,.42),('trim',.022,.11)]:
            mask=label==name
            self.trace(mask,P[mask],N[mask],offset,limit,.02,1)
        crest=np.char.startswith(label,'battlement')
        if crest.any():self.trace(crest,P[crest],N[crest],.19,.53,.012,1)
        p=P[crest]
        z0=5.64 if self.key.endswith('ReynoldsClubhouse')else 15.34 if self.key.endswith('MandelHall') else 15.44
        delta=z0-p[:,2]
        for a,b in merlons:
            j=int((b-a)[:2].argmax());k=1-j
            t=np.minimum(p[:,j]-a[j],b[j]-p[:,j])
            delta=np.maximum(delta,np.minimum(t,.42-abs(p[:,k]-(a[k]+b[k])*.5)))
        self.alpha[crest]=np.clip(127.5+delta*1580,0,255)
        # Exterior face of projecting grids shares the original representative
        # stone material. Avoid pulling dark glazing onto the mullion.
        for name,ids in self.pick:
            if not len(ids):continue
            mask=label==name
            self.idx[mask]=ids[np.argmax(self.mid.area[ids])];self.b[mask]=[.29,.37,.34];self.priority[mask]=5
        super().project()
    def soft(self,v,mask):
        from scipy.ndimage import gaussian_filter
        # Suppress sampling of individual mortar lines behind the footprint
        # of a single distant texel. Normalize inside the same roof charts.
        a=np.zeros((*self.hit.shape,4),'f4')
        q=np.zeros(len(self.f),bool);q[mask]=True
        yy,xx=np.where(self.hit);key=yy[q],xx[q]
        a[key]=np.c_[v[q,:3],np.ones(q.sum())]
        blend=gaussian_filter(a,(.59,.59,0))[key]
        v[q,:3]=encode(blend[:,:3]/np.maximum(.1,blend[:,3:]))
    def touch(self,role,v):
        t=np.isin(self.part,['grille','sill'])
        if role=='Normal':v[t,:3]=[128,128,255]
        roof=self.part=='roof';crest=np.char.startswith(self.part,'battlement')
        if role=='Normal':
            u=unit((v[roof,:3].astype(float)-127.5)*[.38,.38,1.])
            v[roof,:3]=encode(u*127.5+127.5)
            v[crest,:3]=[128,128,255]
        if role=='BaseColor':
            self.soft(v,roof)
            for g in (crest,self.part=='grille',np.isin(self.part,['merlon','parapet'])):
                z=v[g,:3].astype(float)
                if len(z):v[g,:3]=encode(np.maximum(z,np.median(z,axis=0)*.86))
            v[:,3]=self.alpha
            sel=np.isin(self.part,['wall','entry','pier','roof','gable','spike','stack'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel])
            f=self.mid.n[self.idx[sel]];x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*np.pi/5:
                ray=unit(.52*f+np.cos(a)*x+np.sin(a)*y)
                _,d,_=self.mid.cast(p+.004*f,ray)
                shade+=np.maximum(0.,1.-d/.39)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/25)[:,None])
if __name__=='__main__':
    root,geo,out=map(Path,sys.argv[1:4])
    for name in names[1:]:
        key="Chicago/"+name
        for f in map(Path,sys.argv[4:]):
            path=f/'edits'/key
            if not path.is_dir():continue
            for v in path.iterdir():
                d=out/'edits'/key/v.name
                d.parent.mkdir(parents=True,exist_ok=True)
                assert not d.exists()
                shutil.copyfile(v,d)
        apply(Companion,key,root,geo,None,out,1024,6,win=None)
