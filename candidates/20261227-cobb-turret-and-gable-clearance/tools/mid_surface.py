"""Transfer an existing middle-tier material onto an unwrapped distant mesh using an architecture-specific depth pass."""
from bake_far import *
from anchor_faces import fbx
from rays import bary
def shade_frame(src,dst):
    # Rotate the high-frequency part of the old normal field to the sampled smooth normal.
    # Retain the handedness of the two UV frames. Opposed samples do not transfer a bump direction.
    s,t=src[:,2],dst[:,2]
    x=src[:,0]
    det=np.sign(np.einsum('ij,ij->i',np.cross(x,src[:,1]),s))
    denom=1.+np.einsum('ij,ij->i',s,t)
    safe=(denom>.35)&(det!=0.)
    p=x-(s+t)*(np.einsum('ij,ij->i',x,t)/np.maximum(.1,denom))[:,None]
    p=unit(p)
    R=np.stack([p,np.cross(t,p)*det[:,None],t],1)
    R[~safe]=dst[~safe]
    return R,dst
class Transfer:
    def __init__(self,root,geo,dest,k,s=1024,pad=7):
        m=np.load(geo/(k+'.npz'))
        self.names=m['names']
        self.root,self.dest,self.key=root,dest,k
        self.stem=j(root/'index.json')[k]['base']
        self.s,self.pad=s,pad;self.cfg={}
        self.old,self.mid=fbx(root,k,1)
        self.src=root/'staged'/k;self.output=dest/'edits'/k
        self.output.mkdir(parents=True,exist_ok=True)
        self.N=np.load(root/'cache'/k/(self.old.name+'.npz'))['n'].astype('f8')
        self.body=Mesh(m['p'],m['t'])
        self.smooth=np.repeat(self.body.n[:,None,:],3,axis=1)
    def unwrap(self):
        body=self.body;s=self.s
        if hasattr(self,'customatlas'):
            q,atlas=self.customatlas();n=0
        else:
            q,atlas=compact(body.p,body.t,s,self.pad)
            q,n=reserve_gaps(q,s)
        if hasattr(self,'reserve_detail'):q=self.reserve_detail(q)
        for name,precision in [('fp16',q.astype('f2').astype('f8')),('fp32',q)]:
            val=measure(precision)
            assert not val['small'] and not val['intersections'],val
            atlas[name]=val
        body.uv=q;self.pix=texels(q,s);hit=self.pix>=0
        self.hit=hit;f=self.pix[hit];self.f=f
        self.part=self.names[f]
        count=np.bincount(f,minlength=len(q));assert min(count)>0
        atlas.update(moved=int(n),minimum_texels=int(min(count)),live=int(len(f)))
        self.cfg['atlas']=atlas
        y,x=np.where(hit)
        w=bary(q[f],np.column_stack([x+.5,s-y-.5])/s);self.w=w
        self.pos=blend3(body.tri[f],w);self.normal=body.n[f]
        self.idx=np.full(len(f),-1,int);self.b=np.zeros((len(f),3))
        self.priority=np.full(len(f),-1,'i')
    def trace(self,mask,p,n,out=.6,depth=1.65,cosine=.01,priority=0):
        # p and n must be defined consistently for all selected texels.
        choose=np.flatnonzero(mask)
        if not len(choose):return
        direction=unit(n if n.ndim>1 else np.broadcast_to(n,p.shape))
        idx,d,b=self.mid.cast(p+direction*out,-direction)
        good=(idx>=0)&(d<depth)&(np.einsum('ij,ij->i',self.mid.n[idx],direction)>cosine)&(self.priority[choose]<priority)
        use=choose[good]
        self.idx[use]=idx[good];self.b[use]=b[good];self.priority[use]=priority
    def project(self):
        p,n=self.pos,self.normal
        mask=self.priority<0;self.trace(mask,p[mask],n[mask],.47,1.34,.02,0)
        mask=self.priority<0
        if mask.any():
            idx,d,w,miss=project_old(self.mid,p[mask],n[mask])
            self.idx[mask]=idx;self.b[mask]=w;self.cfg['nearest']=int(miss.sum())
        target=blend3(self.mid.tri[self.idx],self.b)
        D=np.linalg.norm(target-p,axis=1)
        self.cfg['projection']={k:dict(samples=int(sum(sub)),fallback=int((self.priority[sub]<0).sum()),
                m_p50_90_99=np.percentile(D[sub],[50,90,99]).round(6).tolist())for k in np.unique(self.part) if (sub:=self.part==k).any()}
    def export(self):
        k=self.key;nm=self.stem+'_LOD2';s=self.s
        f0=nm+'.fbx'
        self.cfg['body']=rewrite(self.src/f0,self.root/'cache'/k/(f0+'.npz'),self.output/f0,self.body.p,self.body.t,self.body.uv,self.smooth)
        idx=self.idx;assert min(idx)>=0
        uv=self.mid.sample(idx,self.b)
        old=framing(self.mid,self.mid.uv,idx,self.b,self.N)
        new=framing(self.body,self.body.uv,self.f,self.w,self.smooth)
        pair=shade_frame(old,new)
        hit=self.hit;d,pad_map=distance_transform_edt(~hit,return_indices=True)
        border=(~hit)&(d<self.pad+1);y,x=pad_map[:,border]
        self.cfg['textures']={}
        for role in ROLES:
            src=self.src/(self.stem+'_'+role+'.png')
            if (self.src/(self.stem+'_LOD1_'+role+'.png')).is_file():
                src=self.src/(self.stem+'_LOD1_'+role+'.png')
            arr=np.asarray(Image.open(src))
            vals=recolor(role,arr,uv,pair)
            ref=self.src/(nm+'_'+role+'.png')
            with Image.open(ref)as im:c=len(im.getbands())
            transparent=role=="BaseColor" and getattr(self,"clip",False)
            if transparent:c=4
            if c==4 and vals.shape[1]==3:vals=np.c_[vals,np.full(len(vals),255,'u1')]
            vals=vals[:,:c].copy()
            self.touch(role,vals)
            rgb=np.zeros((s,s,c),dtype='u1')
            if role=='Normal':
                rgb[:,:,:3]=[128,128,255]
                assert vals[:,2].min()>=127
            rgb[hit]=vals;rgb[border]=rgb[y,x]
            path=self.output/ref.name
            if transparent:Image.fromarray(rgb).save(path,compress_level=9)
            else:path.write_bytes(encode_png(ref.read_bytes(),rgb))
            self.cfg['textures'][role]=dict(sha=digest(path),bytes=path.stat().st_size,delta=path.stat().st_size-ref.stat().st_size)
    def touch(self,role,vals):pass
    def report(self):
        save(self.dest/'records'/(self.key+'-far.json'),self.cfg)
        print(self.cfg['atlas']['live'],self.cfg['body']['after'],sum(v['delta']for v in self.cfg['textures'].values()),flush=True)
def project_panes(root,out,k,provider=1):
    src,win=fbx(root,k,provider,'_Win')
    ref,_=fbx(root,k,2,'_Win')
    cache=root/'cache'/k
    shading=np.load(cache/(src.name+'.npz'))['n'].astype('f8')
    return rewrite(ref,cache/(ref.name+'.npz'),out/'edits'/k/ref.name,win.p,win.t,win.uv,shading)
