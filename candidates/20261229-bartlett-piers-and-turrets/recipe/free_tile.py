"""Allocate a guarded strip in unused UV space. Keep both float and half-precision charts untouched."""
from geo import *
from PIL import Image,ImageDraw
from scipy.ndimage import maximum_filter
from palette import srgb_decode,srgb_encode,sample,encode
from roof_atlas import texture,ROLES
from texture_finish import encode_png
from png_lossless import compact
from guard8 import unsafe
from surface import tangent_basis
from hashlib import sha256
import shapely as sh
import io

class Spare:
    def __init__(self,a,used,S=1024,guard=5):
        self.source=a;self.size=S;self.pad=guard
        self.bit=np.zeros((S,S),dtype=bool)
        q=np.concatenate([used.astype(t).astype('f8')for t in ['f4','f2']])*S
        self.tree=sh.STRtree(sh.polygons(q))
        mask=Image.new('1',(S,S));draw=ImageDraw.Draw(mask)
        for t in np.floor(q).astype(int):draw.polygon(t.ravel().tolist(),fill=1)
        self.bit[:]=maximum_filter(np.array(mask),size=2*guard+1)
        self.bit[:1]=self.bit[-1:]=True
        self.bit[:,:1]=self.bit[:,-1:]=True
        self.entries=[]
    def find(self,choices):
        n=self.pad
        total=np.pad(self.bit.cumsum(0).cumsum(1),((1,0),(1,0)))
        for u,v in choices:
            w,h=u+n*2,v+n*2
            c=total[h:,w:]+total[:-h,:-w]-total[h:,:-w]-total[:-h,w:]
            for y,x in zip(*np.where(c==0)):
                if self.tree.query(sh.box(x-n,y-n,x+w+n,y+h+n),predicate='intersects').size:continue
                self.bit[y:y+h,x:x+w]=True
                return int(x),int(y),int(u),int(v)
        raise ValueError(('no usable gap',choices[-1]))
    def add(self,label,tri,params,choices,sampler):
        x,y,w,h=self.find(choices)
        p=self.pad;S=self.size
        Y,X=np.mgrid[-p:h+p,-p:w+p]
        u=np.clip((X.ravel()+.5)/w,0.,1.)
        v=np.clip((Y.ravel()+.5)/h,0.,1.)
        q=(params*[w,h]+[x+p,y+p])/S
        assert not np.any(unsafe(q)) and np.isfinite(q).all()
        tx,ty=tangent_basis(tri,q,flat(tri))
        M=np.stack([tx[0,0],ty[0,0],normal(tri)[0]])
        data=sampler(u,v,M,w,h)
        self.entries.append((dict(label=label,x=x,y=y,side=[w,h],pad=p),data))
        return q
    def save(self,where):
        d=where/self.source.k;d.mkdir(exist_ok=True,parents=True)
        result={}
        for role in ROLES:
            f=texture(self.source,role)
            raw=f.read_bytes()
            a=np.array(Image.open(io.BytesIO(raw)));S=self.size
            assert a.shape[:2]==(S,S)
            keep=a.copy()
            for rec,data in self.entries:
                w,h=rec['side'];p=self.pad;x,y=rec['x'],rec['y'];w+=2*p;h+=2*p
                s=data[role].reshape(h,w,-1)[::-1]
                if s.shape[2]==a.shape[2]+1:
                    assert s[:,:,3].min()==255
                    s=s[:,:,:3]
                if s.shape[2]==3 and a.shape[2]==4:s=np.dstack((s,np.full((h,w),255,'u1')))
                assert s.shape[2]==a.shape[2]
                a[S-y-h:S-y,x:x+w]=s
            count=int(np.any(a!=keep,2).sum())
            blob=raw
            if count:
                b=encode_png(raw,a);c=compact(b,2)
                if isinstance(c,tuple):c=c[0]
                blob=min((b,c),key=len)
                assert np.array_equal(np.asarray(Image.open(io.BytesIO(blob))),a)
                with (d/f.name).open('xb') as fp:fp.write(blob)
            result[role]=dict(changed_pixels=count,delta=len(blob)-len(raw),sha=sha256(blob).hexdigest())
        return dict(charts=[x[0]for x in self.entries],textures=result)
def material(a,tids,bary,M):
    q=np.einsum('ij,ijk->ik',bary,a.q[tids])
    tx,ty=tangent_basis(a.tri[tids],a.q[tids],flat(a.tri[tids]))
    R=np.stack([tx[:,0],ty[:,0],normal(a.tri[tids])],axis=1)
    result={}
    for role in ROLES:
        arr=np.asarray(Image.open(texture(a,role)))
        c=sample(arr,q,role)
        if role=='Normal':
            n=(c[:,:3]-127.5)/127.5
            n[:,2]=abs(n[:,2])
            local=np.einsum('ij,ijk->ik',n,R)@M.T
            local[:,2]=np.maximum(.25,local[:,2])
            c[:,:3]=127.5*(1.+local/np.linalg.norm(local,axis=1)[:,None])
        result[role]=encode(c)
    return result
