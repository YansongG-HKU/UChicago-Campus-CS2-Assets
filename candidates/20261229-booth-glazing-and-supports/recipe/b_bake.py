"""Preserve the dark support behind all _Win parts after unwrapping the new far body."""
from b_far import *
from building_parts import Bake,Tiles,SimpleNamespace
from palette import sample,encode
from PIL import Image
from texture_finish import encode_png
from png_lossless import compact
from fbx_helpers import digest
from scipy.ndimage import distance_transform_edt
def chart_guard(b,w,size):
    # Project each actual light opening onto vertical opaque faces at the
    # authored 13 mm offset. Clip against each triangle, then transport to UV.
    mask=np.zeros((size,size),bool)
    tot=0.;count=0
    parts=[];pieces=defaultdict(list)
    for idx,(n,t,q)in enumerate(zip(b.n,b.tri,b.uv)):
        if abs(n[2])>.001:continue
        ax=int(abs(n).argmax())
        use=(w.n@n>.99999)&(abs((w.tri[:,0]-t[0])@n-.013)<.00007)
        if not np.any(use):continue
        raw=np.delete(w.tri[use],ax,axis=2)
        wall=np.delete(t,ax,axis=1)
        r=sh.intersection(sh.polygons(raw),sh.Polygon(wall))
        good=sh.area(r)>1.e-9
        for j in np.flatnonzero(use)[good]:pieces[j].append(sh.Polygon(wall))
        r=r[good]
        if not len(r):continue
        tot+=sum(sh.area(r));count+=len(r)
        A=np.linalg.solve(wall[1:]-wall[0],q[1:]-q[0])
        uv=sh.transform(r,lambda u:((u-wall[0])@A+q[0])*size)
        parts.extend(uv)
        qh=q.astype('f2').astype('f8')
        if not np.array_equal(q,qh):
            Ah=np.linalg.solve(wall[1:]-wall[0],qh[1:]-qh[0])
            parts.extend(sh.transform(r,lambda u:((u-wall[0])@Ah+qh[0])*size))
    assert len(pieces)==len(w.t)
    # Check every projected corner against its own union after the FBX
    # axis conversion. The 40 micrometre allowance is below the 0.1 mm
    # edge-intersection threshold, independently of summed area loss.
    peak=0
    for i,x in pieces.items():
        patch=sh.union_all(x)
        ax=int(abs(w.n[i]).argmax())
        wall=np.delete(w.tri[i],ax,axis=1)
        peak=max(peak,float(sh.distance(patch,sh.points(wall)).max()))
        assert sh.covers(sh.buffer(patch,.00004),sh.Polygon(wall)),(i,wall,patch,peak)
    assert abs(tot-w.area.sum())<.01,(tot,w.area.sum())
    print('corner deviation',peak,flush=True)
    # Pixel-centre footprint for a bilinear lookup, plus a guard for
    # quantization. Never allow the mask to wrap across the atlas.
    for poly in parts:
        x,y,X,Y=poly.bounds
        left=max(0,int(x)-1);right=min(int(X)+2,size)
        lo=max(0,int(y)-1);hi=min(int(Y)+2,size)
        i,j=np.meshgrid(np.arange(left,right)+.5,np.arange(lo,hi)+.5)
        ok=sh.intersects(poly,sh.box(i-1.031,j-1.031,i+1.031,j+1.031))
        mask[lo:hi,left:right]|=ok
    print('covered',round(tot,5),count,len(parts),int(mask.sum()),flush=True)
    return mask[::-1].copy()
class CourtAtlas(Bake):
    density={'plinth':.21,'base':1.26,'court':.96,'floor':.47,'steps':.86,'entry':1.33,'transition':.57,
       'second':1.2,'roof':.66,'offices':1.41,'columns':.69,'ridge':.50}
    reach={'plinth':(.118,.226,.2),'base':(.953,1.11,.9),'second':(.954,1.15,.9),'court':(.94,1.12,.8),
      'steps':(.223,.55,.71),'entry':(.14,.3,.32),'transition':(.08,.26,.90),'roof':(.12,.25,.8),
      'offices':(.228,.47,.6),'columns':(.16,.4,.2),'ridge':(.16,.34,.1),'floor':(.125,.39,.4)}
    def customatlas(self):
        # The 4,893 glazing triangles use narrow horizontal strips. Reserve
        # extra vertical samples at the wall to keep the stone below the sill.
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def priority(c):
            if c.key in ('base','second','offices','court') and abs(c.norm[2])<.0001:
                return np.array([.92,3.6])
            return self.density.get(c.key,1.)
        tiles=Tiles([body],self.s,self.pad,4,priority)
        return tiles.q,tiles.stat
    def touch(self,role,val):
        buf=np.asarray(Image.open(self.src/(self.stem+'_'+role+'.png')))
        for group,x,y in [('ridge',.875,.25),('columns',.875,.25),('plinth',.125,.25),('floor',.125,.25),('entry',.125,.25)]:
            color=sample(buf,np.array([[x,y]]),role)[0]
            if role=='Normal':color[:3]=[128,128,255]
            val[self.part==group]=encode(color)
        # Coarse wall rays sometimes meet the deep underside of an
        # adjacent bay. Keep the original stone, including its local pattern,
        # on each measured opaque strip. The narrow window lighting margin
        # is applied separately in both UV precisions during export.
        low=(self.part=='base')&(self.pos[:,2]>2.15)&(self.pos[:,2]<5.61)
        portal=(self.pos[:,0]<-44.86)&(self.pos[:,1]>13.10)&(self.pos[:,1]<19.82)&(self.pos[:,2]<4.075)
        second=(self.part=='second')&(self.pos[:,2]>7.)&(self.pos[:,2]<10.205)
        use=(low&~portal)|second
        if not hasattr(self,'stone'):
            tx=self.pos[use]
            mid=self.mid
            # The original limestone spans [0.004,0.246] x [0.004,0.496].
            marker=np.array([.125,.25])
            shape=(np.abs(mid.uv-marker)<[.122,.247]).all((1,2))
            shape&=(abs(mid.n[:,2])<.001)&(np.ptp(mid.tri[:,:,2],axis=1)>=3.19)
            use_i=np.flatnonzero(shape)
            assert len(use_i)>30
            mesh=soup(mid.tri[use_i])
            n=self.normal[use].copy();n[:,2]=0.
            n/=np.maximum(.01,np.linalg.norm(n,axis=1,keepdims=True))
            i,r,t=mesh.cast(tx+n*1.5,-n)
            uv=mid.sample(use_i[i],t)
            ok=(i>=0)&(r<1.76)&((mesh.n[i]*n).sum(1)>.99)
            uv[~ok]=[.139,.303]
            self.stone=uv
            self.cfg['bands']=dict(samples=len(i),backed=int(ok.sum()))
        # 16 taps across the existing chart tame a one-texel stone joint
        # without extending it up an entire coarse wall.
        color=np.mean([sample(buf,np.clip(self.stone+[x,y],[.004,.004],[.246,.496]),role)
                  for x in (-.0045,-.0015,.0015,.0045) for y in (-.009,-.003,.003,.009)],axis=0)
        if role=='Normal':color[:,:3]=[128.,128.,255.]
        val[use]=encode(color)
        # On the lower lip, the coarse surface can be 1.4 m below
        # its middle counterpart. Use the sampled vault-facing limestone
        # rather than picking up unrelated dark glazing on the other side.
        under=(self.part=='transition')&(self.normal[:,2]<-.97)
        sx=self.pos[under]
        i,d,t=self.mid.cast(np.column_stack([sx[:,:2],np.full(len(sx),5.305)]),
                            np.tile([0.,0.,1.],(len(sx),1)))
        valid=(i>=0)&(d<1.73)&(self.mid.n[i,2]<-.999)
        uv=self.mid.sample(i,t)
        valid&=((uv>[.002,.002])&(uv<[.248,.498])).all(1)
        uv[~valid]=[.139,.303]
        color=sample(buf,uv,role)
        if role=='Normal':color[:,:3]=[128.,128.,255.]
        val[under]=encode(color)
        if role=='BaseColor':
            win=readmesh(self.root,K,0,'_Win')
            self.guard=chart_guard(self.body,win,self.s)
    def export(self):
        super().export()
        k=self.stem
        for role in ['BaseColor','Normal','MaskMap','Emissive','ControlMask']:
            path=self.output/(k+'_LOD2_'+role+'.png')
            initial=path.read_bytes()
            data=np.asarray(Image.open(path)).copy()
            buf=np.asarray(Image.open(self.src/(k+'_'+role+'.png')))
            color=encode(sample(buf,np.array([[.375,.75]]),role)[0])
            if role=='BaseColor':assert color.tolist()==[56,64,68,255]
            if role=='Normal':color[:3]=[128,128,255]
            data[self.guard]=color
            # Fill border texels by their nearest painted or struck texel.
            dist,src=distance_transform_edt(~(self.hit|self.guard),return_indices=True)
            patch=(dist>0)&(dist<self.pad+1)
            data[patch]=data[tuple(src[:,patch])]
            path.write_bytes(compact(encode_png(initial,data),2))
            assert np.array_equal(data,np.asarray(Image.open(path)))
            self.cfg['textures'][role]=dict(sha=digest(path),bytes=path.stat().st_size,delta=path.stat().st_size-(self.src/path.name).stat().st_size,
                dark_pixels=int(self.guard.sum()),wall_value=color.tolist())
def run(d,out,grid=4,S=1024):
    layers=make(d)
    tri=store(out,K,layers)
    b=soup(tri);src=readmesh(d,K,0,'_Win')
    assert not check(b)['same']['count'] and not classify(b,src)['interior']
    CourtAtlas(d,out/'geo',out,K,S,5).apply(grid)
if __name__=='__main__':run(P(sys.argv[1]),P(sys.argv[2]),*map(int,sys.argv[3:]))
