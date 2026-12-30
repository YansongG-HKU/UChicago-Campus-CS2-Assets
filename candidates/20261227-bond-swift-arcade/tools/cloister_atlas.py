"""Use only reimported Bond–Swift surfaces and the five original map roles.
The four through bays on either side carry two narrow cutout layers.
"""
from morningside_transfer import apply
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
from cloister_detail import CLO,X,Y
from scipy.spatial import cKDTree
class Arcade(Transfer):
    clip=True
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            if c.key=='screen':return 2.29
            if c.key=='wall':return 2.12 if abs(c.norm[0])>.98 else .89
            if c.key in ('vault','floor'):return .67
            if c.key=='eave':return .83
            if c.key=='finial':return 1.01
            return 1.07
        t=Tiles([body],self.s,self.pad,4,density)
        return t.q,t.stat
    def project(self):
        p,n=self.pos,self.normal
        self.opacity=np.full(len(p),255.,float)
        # Four two-bay groups per surface. Ray starts exclude the
        # adjacent buildings and the opposite arcade. Use the same aperture
        # on the outer skin and the inner return.
        w=self.part=='wall'
        lateral=w&(abs(p[:,0]-X)>3.805)&(abs(n[:,0])>.995)&(abs(p[:,1]-Y)>1.56)&(p[:,2]<4.65)&(p[:,2]>.77)
        group=(self.part=='screen')|lateral
        for s in (-1,1):
            sel=group&((p[:,0]-X)*s>0)
            iy=np.where(sel)[0];d=np.broadcast_to([-s,0.,0.],(len(iy),3))
            q=p[iy].copy()
            q[:,0]=X+s*4.18
            i,dd,w=self.mid.cast(q,d)
            visible=(i>=0)&(dd<.941)
            self.opacity[iy[~visible]]=0
            fill=cKDTree(q[visible,1:]).query(q[:,1:])[1]
            self.idx[iy]=i[visible][fill];self.b[iy]=w[visible][fill];self.priority[iy]=4
            self.cfg[str(s)]=dict(samples=len(q),solid=int(visible.sum()))
        for part,o,lim in [('wall',.24,.7),('reveal',.29,.67),('pier',.35,.84),('eave',.056,.153),('floor',.031,.17),
            ('vault',.041,.128),('finial',.14,.39)]:
            sel=self.part==part
            self.trace(sel,p[sel],n[sel],o,lim,.01,1)
        super().project()
        from cloister_shell import side
        # Clear the inner skin only on the true reveals. Use the same
        # boundary on both sides of the projected tracery. Interpolate
        # over a single texel to prevent quantisation at the sill.
        import shapely as sh
        both=group|((self.part=='wall')&(abs(n[:,0])>.995)&(abs(p[:,1]-Y)>1.56)&(p[:,2]<4.65)&(p[:,2]>.77))
        ii=np.flatnonzero(both);q=p[ii][:,1:]-[Y,0]
        cut=np.zeros(len(q),bool)
        for j in (-2,-1,1,2):cut|=sh.contains_xy(sh.Polygon(side(j)),q[:,0],q[:,1])
        self.opacity[ii[~cut]]=255.
        self.opacity[ii[cut&~group[ii]]]=0.
    def touch(self,role,v):
        if role=='Normal':
            v[(self.part=='screen')|((self.part=='wall')&(abs(self.normal[:,0])>.99)&(abs(self.pos[:,1]-Y)>1.56)),:3]=[128,128,255]
        if role=='BaseColor':
            v[:,3]=self.opacity
            sel=np.isin(self.part,['pier','wall','eave'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel]);f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(10)*np.pi/5:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.40)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/26)[:,None])
if __name__=='__main__':
    root,geo,dest,edits=map(Path,sys.argv[1:5])
    apply(Arcade,CLO,root,geo,edits,dest,1024,6,win=None)
