"""Resample the middle FBX in linear light per distant texel. No change to active texel count or map dimensions."""
from mid_surface import *
from palette import srgb_decode,srgb_encode
from png_lossless import compact as lossless
class Filtered:
    grid=4
    def capture(self,roles):
        # Fixed grid centres over the footprint. Keep the same jitter for all material maps.
        # Treat neighbouring triangles as a continuous surface until the visibility test fails.
        # Reuse the centre at silhouettes when there is no valid sample within the depth limit.
        geos=['idx','b','priority','pos','normal','part','w','f']
        orig={k:getattr(self,k)for k in geos}
        xs,ys=np.where(self.hit)[::-1];dst=self.body.uv
        fx=orig['f']
        totals={k:np.zeros((len(fx),v.shape[2]),'f8')for k,v in roles.items()}
        new=framing(self.body,dst,fx,self.w,self.smooth)
        n=self.grid
        order=np.array([(i,j)for i in range(n)for j in range(n)])
        for index,pair in enumerate(order):
            uv=(np.column_stack([xs,self.s-1-ys])+(pair+.5)/n)/self.s
            tw=bary(dst[fx],uv)
            source=blend3(self.body.tri[fx],tw)
            # Limit extrapolation to avoid jumping across a thin ridge.
            dc=np.linalg.norm(source-orig['pos'],axis=1)
            sl=np.minimum(.32/np.maximum(dc,1e-8),1.)
            source=orig['pos']+sl[:,None]*(source-orig['pos'])
            ti=orig['idx'].copy();tu=orig['b'].copy()
            ids=np.full(len(ti),-1,dtype='i4')
            for mask,out,limit,cosine in self.passes():
                if not np.any(mask):continue
                self.idx,self.b,self.priority=ti,tu,ids
                self.trace(mask,source[mask],orig['normal'][mask],out,limit,cosine,2)
            mask=ids<0
            self.idx,self.b,self.priority=ti,tu,ids
            self.trace(mask,source[mask],orig['normal'][mask],.47,1.34,.02,0)
            assert ti.min()>=0
            old=framing(self.mid,self.mid.uv,ti,tu,self.N)
            R,N=shade_frame(old,new)
            positions=self.mid.sample(ti,tu)
            for role,img in roles.items():
                x=sample(img,positions,role)
                if hasattr(self,'filtered_samples'):self.filtered_samples(x,role,ti,tu)
                if role=='BaseColor':
                    x[:,:3]=srgb_decode(x[:,:3])
                elif role=='Normal':
                    local=x[:,:3]/127.5-1.
                    local[:,2]=np.abs(local[:,2])
                    global_n=np.einsum('ni,nij->nj',unit(local),R)
                    local=np.einsum('nj,nij->ni',global_n,N)
                    local[:,2]=np.maximum(local[:,2],.12)
                    x[:,:3]=unit(local)
                totals[role]+=x
            print('sample',index+1,'of',n*n,'fallback',np.sum(ids<0),flush=True)
        for k,v in orig.items():setattr(self,k,v)
        for role,x in totals.items():
            x/=n*n
            if role=='BaseColor':x[:,:3]=srgb_encode(x[:,:3])
            if role=='Normal':x[:,:3]=(unit(x[:,:3])+1.)*127.5
        self.cfg['filter']={'strata':n*n,'pattern':'cell centres','space':'linear sRGB','normal':'rotated unit vectors'}
        return totals
    def passes(self):
        yield np.ones(len(self.f),bool),.47,1.34,.02
    def export(self):
        k=self.key;nm=self.stem+'_LOD2';s=self.s
        f0=nm+'.fbx'
        self.cfg['body']=rewrite(self.src/f0,self.root/'cache'/k/(f0+'.npz'),self.output/f0,self.body.p,self.body.t,self.body.uv,self.smooth)
        hit=self.hit;d,pad_map=distance_transform_edt(~hit,return_indices=True)
        border=(~hit)&(d<self.pad+1);y,x=pad_map[:,border]
        self.cfg['textures']={}
        maps={}
        for role in ROLES:
            src=self.src/(self.stem+'_'+role+'.png')
            if (self.src/(self.stem+'_LOD1_'+role+'.png')).is_file():
                src=self.src/(self.stem+'_LOD1_'+role+'.png')
            maps[role]=np.asarray(Image.open(src))
        for role,color in self.capture(maps).items():
            vals=encode(color)
            ref=self.src/(nm+'_'+role+'.png')
            with Image.open(ref)as im:c=len(im.getbands())
            if c==4 and vals.shape[1]==3:vals=np.c_[vals,np.full(len(vals),255,'u1')]
            vals=vals[:,:c].copy()
            self.touch(role,vals)
            rgb=np.zeros((s,s,c),dtype='u1')
            if role=='Normal':
                rgb[:,:,:3]=[128,128,255]
                assert vals[:,2].min()>=127
            rgb[hit]=vals;rgb[border]=rgb[y,x]
            path=self.output/ref.name
            with path.open('xb') as fp:fp.write(lossless(encode_png(ref.read_bytes(),rgb),2))
            assert np.array_equal(rgb,np.asarray(Image.open(path)))
            self.cfg['textures'][role]=dict(sha=digest(path),bytes=path.stat().st_size,delta=path.stat().st_size-ref.stat().st_size)
