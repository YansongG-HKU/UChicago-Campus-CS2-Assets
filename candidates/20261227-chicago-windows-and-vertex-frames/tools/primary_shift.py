"""Keep fine trim on the same donor neighbourhood unless the measured transfer requires a free chart."""
from guard25_01 import *
def options(a):
    # Shift the whole face across a representable rounding boundary.
    # A positive diagonal transform preserves tangent and winding.
    h=a.astype('f2')
    result=[np.zeros_like(a[:,0,:])]
    for v in (-1.,1.):
        nxt=np.nextafter(h,v*np.float16(2.)).astype('f8')
        r=h.astype('f8')*.464+nxt*.536-a
        result.extend(r.transpose(1,0,2))
    R=np.stack(result,axis=1)
    x,y=np.meshgrid(np.arange(7),np.arange(7))
    mv=np.stack([R[:,x.ravel(),0],R[:,y.ravel(),1]],axis=-1)
    t=a[:,None]+mv[:,:,None,:]
    valid=(~unsafe(t.reshape(-1,3,2))).reshape(len(a),-1)
    valid&=(t.min((2,3))>.000001)&(t.max((2,3))<.999999)
    d=np.sqrt(np.sum(mv**2,2))
    i=np.argmin(np.where(valid,d,np.inf),1)
    v=t[np.arange(len(a)),i]
    return v,valid.any(1)
def sampler(q,r,stem):
    sample_points=np.asarray([[i,j,5-i-j]for i in range(6)for j in range(6-i)],float)/5
    stats=np.zeros((len(q),len(ROLES),3))
    for l,role in enumerate(ROLES):
        img=np.asarray(Image.open(stem.with_name(stem.name+'_'+role+'.png')))
        for z in range(0,len(q),5000):
            sel=slice(z,z+5000)
            fetch=lambda a:sample(img,(sample_points@a[sel]).reshape(-1,2),role)
            delta=np.abs(fetch(q)-fetch(r)).reshape(len(q[sel]),-1)
            stats[sel,l]=np.c_[delta.max(1),np.percentile(delta,95,axis=1),delta.mean(1)]
    return stats
def solve(root,dest,k):
    raw=j(root/'index.json')[k]['base'];stem=root/'staged'/k/raw
    meshes,q,w=levels(root,k,[0,1])
    a,inv=np.unique(q[w],axis=0,return_inverse=True);S=Image.open(stem.with_name(raw+'_BaseColor.png')).width
    v,valid=options(a)
    stats=sampler(a,v,stem)
    risk=(stats[:,:,0].max(1)>2.2)|(stats[:,:,2].max(1)>.52)|~valid
    print(k,len(a),int(valid.sum()),int(risk.sum()), 'native shift px',np.percentile(np.linalg.norm((v-a)*S,axis=-1).max(1),[0,50,95,100]).round(4),'transfer',np.percentile(stats[:,:,0].max(1),[50,90,95,99,100]).round(2),flush=True)
    np.savez_compressed(dest/(k.split('/')[1]+'.npz'),v=v,valid=valid,stats=stats,orig=a,risk=risk,S=S)
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3]);dest.mkdir(exist_ok=True)
    for k in sys.argv[3:]:solve(root,dest,k)
