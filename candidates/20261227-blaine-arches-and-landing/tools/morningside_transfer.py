"""Transfer the corresponding V7 tier, including Avery's separate LOD1 albedo. Preserve the shared maps."""
import shutil
from mid_surface import *
from avery_courses import K
class Avery(Transfer):
    clip=True
    def reserve_detail(self,q):
        # Allocate four side charts for the two handrails. Keep centre-line sampling stable under 16-bit UV conversion.
        q[:,:,1]=q[:,:,1]*.889+.002
        rank=0
        for sign in [-1,1]:
            for side in [-1,1]:
                i=np.where((self.names=="rail")&(self.body.n[:,0]*side>.99)&(self.body.tri[:,:,0].mean(1)*sign>0))[0]
                assert len(i)==2
                x,y,z=self.body.tri[i].transpose(2,0,1)
                u=(y+15.5767)/3.5938
                v=(z+.238-u*1.7374)/3.1579
                q[i]=np.stack([(rank*215+23+177*u),(915+98*v)],2)/1024.
                rank+=1
        return q.astype('f4').astype('f8')
    def project(self):
        shaft=(self.names=="shaft")&(abs(self.body.n[:,2])<.01)
        v=self.body.tri[shaft].copy()
        v[:,:,0]-=np.array([-6.89,-2.13,2.63,7.39])[np.argmin(abs(v[:,:,0].mean(1)[:,None]-np.array([-6.89,-2.13,2.63,7.39])),axis=1),None]
        v[:,:,1]+=9.1388;v[:,:,2]=0.
        self.smooth[shaft]=unit(v)
        p,n=self.pos,self.normal
        guard=(self.part=='wall')&(p[:,2]<2.6181)
        self.trace(guard,p[guard],n[guard],.035,.084,.3,3)
        for name,step in [('wall',.584),('skylight',.145),('portal',.16),('steps',.035),('ramp',.05),('deck',.035),
                    ('pier',.08),('capital',.52),('beam',.16),('sidelights',.01),('eaves',.045),('vents',.02),('roof',.025)]:
            mask=self.part==name
            self.trace(mask,p[mask],n[mask],step,step+.55,.01,1)
        mask=self.part=='shaft'
        r=unit(blend3(self.smooth[self.f[mask]],self.w[mask]))
        self.trace(mask,p[mask],r,.34,.64,.01,1)
        v0=self.part=="rail"
        self.keep=np.ones(len(p),bool)
        ix=np.flatnonzero(v0);a=p[ix];n0=n[ix]
        j,d,b=self.mid.cast(a+.06*n0,-n0)
        from morningside_shell import groups
        g=groups(self.mid);rails=np.concatenate([g[id] for id in (651,657,663,669,675,681)])
        on=(j>=0)&(d<.20)&np.isin(j,rails)
        # Narrow side charts may hit the deck first. Only the cutout defined by the actual rail is allowed.
        self.keep[ix[~on]]=False
        self.cfg["rail"]=dict(samples=len(ix),solid=int(on.sum()))
        self.idx[ix[on]]=j[on];self.b[ix[on]]=b[on];self.priority[ix[on]]=3
        super().project()
    def touch(self,role,vals):
        if role=='Normal':vals[:,:3]=[128,128,255]
        if role=='BaseColor':
            # Recess and trim shadow at the footprint of the surviving detailed geometry, never at the tower silhouette.
            pick=np.isin(self.part,["wall","skylight","capital","portal","beam"])
            p=blend3(self.mid.tri[self.idx[pick]],self.b[pick]);f=self.mid.n[self.idx[pick]]
            a=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));b=np.cross(f,a)
            shade=np.zeros(len(p))
            for angle in np.arange(10)*(np.pi/5):
                direction=unit(.47*f+np.cos(angle)*a+np.sin(angle)*b)
                hit,d,_=self.mid.cast(p+.003*f,direction)
                shade+=np.maximum(0.,1.-d/.3)
            vals[pick,:3]=encode(vals[pick,:3]*(1.-shade/23.)[:,None])
            vals[~self.keep,3]=0
            vals[self.part=='rail',:3]=[96,100,96]
            self.cfg["projected_trim"]=int(pick.sum())
def apply(cls,key,root,geo,ed,dest,size=1024,pad=7,win=1):
    tr=cls(root,geo,dest,key,size,pad)
    if ed:
        for f in (ed/'edits'/key).iterdir():
            assert not (tr.output/f.name).exists();shutil.copyfile(f,tr.output/f.name)
    tr.unwrap();tr.project();tr.export()
    if win is not None:tr.cfg['win']=project_panes(root,dest,key,win)
    tr.report()
if __name__=='__main__':apply(Avery,K,*map(Path,sys.argv[1:5]),*map(int,sys.argv[5:]))
