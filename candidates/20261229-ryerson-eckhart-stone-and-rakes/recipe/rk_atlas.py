"""Preserve the dark support behind all _Win parts after unwrapping the new far body."""
from rk_distant import *
from sharp_shell import sharp
from building_parts import Bake,Tiles,SimpleNamespace
from palette import sample,encode
from PIL import Image
from texture_finish import encode_png
from png_lossless import compact
from fbx_helpers import digest
from scipy.ndimage import distance_transform_edt
def chart_guard(b,w,size):
    # Project each actual light opening onto vertical opaque faces at the
    # authored 18 mm offset. Clip against each triangle, then transport to UV.
    mask=np.zeros((size,size),bool)
    tot=0.;count=0
    parts=[];pieces=defaultdict(list)
    for idx,(n,t,q)in enumerate(zip(b.n,b.tri,b.uv)):
        if abs(n[2])>.001:continue
        ax=int(abs(n).argmax())
        use=(w.n@n>.99999)&(abs((w.tri[:,0]-t[0])@n-.018)<.00007)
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
class Gothic(Bake):
    density={'rakes':1.27,'threshold':1.32,'foot':.16,'wall':1.61,'bridge':1.52,'balcony':1.08,'lantern':.94,
             'turret':1.62,'portal':1.38,'ornament':.63,'roof':1.12,'stairs':1.28}
    reach={'rakes':(.125,.37,.55),'threshold':(.06,.15,.65),'wall':(.67,1.45,.45),'bridge':(.36,1.35,.62),'balcony':(.16,.5,.52),
           'lantern':(.09,.25,.6),'turret':(.225,.43,.69),'roof':(.385,.975,.55),
           'ornament':(.19,.51,.45),'portal':(.09,.64,.67),'stairs':(.09,.45,.64),'foot':(.21,.375,.95)}
    def touch(self,role,val):
        buf=np.asarray(Image.open(self.src/(self.stem+'_'+role+'.png')))
        for group,x,y in [('foot',.122,.18),('portal',.875,.625)]:
            color=sample(buf,np.array([[x,y]]),role)[0]
            if role=='Normal':color[:3]=[128,128,255]
            val[self.part==group]=encode(color)[:val.shape[1]]
        if self.key in (R,E):
            x,y,z=self.pos.T
            if self.key==E:
                opening=(self.part=='wall')&(abs(y+18.25)<.00004)&(x>=-6.65)&(x<=-3.05)&(z>=.35)&(z<=4.85)
                uv=np.column_stack([.751+.248*(x[opening]+6.65)/3.60,.501+.248*(z[opening]-.35)/4.50])
            else:
                opening=(self.part=='wall')&(abs(y+20.734)<.00004)&(x>=-1.5)&(x<=1.5)&(z>=.93)&(z<=4.45)
                uv=np.column_stack([.751+.248*(x[opening]+1.5)/3.,.501+.248*(z[opening]-.93)/3.52])
            far=np.asarray(Image.open(self.src/(self.stem+'_LOD2_'+role+'.png')))
            panel=sample(far,uv,role)
            if role=='Normal':panel[:,:3]=[128.,128.,255.]
            val[opening]=encode(panel)[:,:val.shape[1]]
            assert opening.sum()>60
            self.cfg['projected_oak_pixels']=int(opening.sum())
        if role=='BaseColor':
            win=readmesh(self.root,self.key,2,'_Win')
            self.guard=chart_guard(self.body,win,self.s)

    def export(self):
        super().export()
        k=self.stem
        for role in ['BaseColor','Normal','MaskMap','Emissive','ControlMask']:
            path=self.output/(k+'_LOD2_'+role+'.png')
            initial=path.read_bytes()
            data=np.asarray(Image.open(path)).copy()
            buf=np.asarray(Image.open(self.src/(k+'_'+role+'.png')))
            color=encode(sample(buf,np.array([[.22102865,.99381511]]),role)[0])
            if role=='BaseColor':assert color[:3].tolist()==[29,35,35]
            if role=='Normal':color[:3]=[128,128,255]
            data[self.guard]=color[:data.shape[2]]
            # Fill border texels by their nearest painted or struck texel.
            dist,src=distance_transform_edt(~(self.hit|self.guard),return_indices=True)
            patch=(dist>0)&(dist<self.pad+1)
            data[patch]=data[tuple(src[:,patch])]
            path.write_bytes(compact(encode_png(initial,data),2))
            assert np.array_equal(data,np.asarray(Image.open(path)))
            self.cfg['textures'][role]=dict(sha=digest(path),bytes=path.stat().st_size,delta=path.stat().st_size-(self.src/path.name).stat().st_size,
                dark_pixels=int(self.guard.sum()),wall_value=color.tolist())
def run(d,k,out,grid=4,size=1024):
    layers=generate(d,k)
    t=store(out,k,layers)
    sharp(out,k)
    m=soup(t)
    assert len(t)<=500 and not test(m)['same']['count']
    assert not clusters(t,(.001,))[0]['above']
    assert not classify(m,readmesh(d,k,2,'_Win'))['interior']
    Gothic(d,out/'geo',out,k,size,5).apply(grid)
if __name__=='__main__':run(P(sys.argv[1]),both[int(sys.argv[3])],P(sys.argv[2]),*map(int,sys.argv[4:]))
