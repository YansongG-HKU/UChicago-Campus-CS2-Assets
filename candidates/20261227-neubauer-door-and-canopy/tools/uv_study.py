from pathlib import Path
import sys,numpy as np,json
from PIL import Image
ROLES=['BaseColor','ControlMask','MaskMap','Normal','Emissive']
KEYS=['Columbia/'+k for k in ['DodgeHall','HamiltonHall','LowMemorialLibrary','MathematicsHall','PupinHall']]+['Penn/VanPeltLibrary']
def sample(img,uv):
    h,w,c=img.shape
    z=uv * [w,-h] + [-.5,h-.5]
    a,b=np.floor(z).astype(int).T
    u,v=(z-np.floor(z)).T
    q=np.stack([img[(b+j)%h,(a+i)%w] for i,j in [(0,0),(1,0),(0,1),(1,1)]],1)
    weights=np.stack([(1-u)*(1-v),u*(1-v),v*(1-u),u*v],1)
    return np.einsum('ni,nic->nc',weights,q),q
def footprint(q,S=4096,dim=32,margin=32):
    n=S//dim
    lo=np.maximum(0,np.floor((q.min(1)*S-margin)/dim).astype(int))
    hi=np.minimum(n,np.ceil((q.max(1)*S+margin)/dim).astype(int))
    delta=np.zeros((n+1,n+1),'i4')
    for a,x in enumerate([lo[:,0],hi[:,0]]):
        for b,y in enumerate([lo[:,1],hi[:,1]]):np.add.at(delta,(y,x),1 if a==b else -1)
    return delta.cumsum(0).cumsum(1)[:n,:n] > 0
def study(src,cached,index):
    for k in KEYS:
        base=index[k]['base'];folder=src/k;u=[];masks=[];vtx=[]
        for lod in ['','_LOD1']:
            b=base+lod
            p=cached/k/(b+'.fbx.npz');r=np.load(p)
            uv=r['uv'].astype('f8')
            area=np.abs(np.linalg.det(uv[:,1:]-uv[:,:1]))
            mask=(area<1e-12)
            u.append(uv);masks.append(mask)
            if (cached/k/(b+'_Gls.fbx.npz')).exists():
                g=np.load(cached/k/(b+'_Gls.fbx.npz'))
                guv=g['uv']
                print('glass',b,len(guv),guv.min((0,1)),guv.max((0,1)),np.sum((np.ptp(guv,axis=1)==0).all(1)),int((~footprint(guv,S=2048,dim=16,margin=8)).sum()))
            t=r['p'][r['t'][mask]].astype('f8');n=r['n'][mask]
            vtx.append(t)
            j=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
            j=j/np.linalg.norm(j,axis=1)[:,None]
            print('basis',b, len(t),np.quantile((j[:,None]*n).sum(-1),[0,.01,.5,1]).round(3), 'tiny',np.max(np.ptp(uv[mask],axis=1)*4096))
        uv=np.concatenate(u);ma=np.concatenate(masks)
        center,idx,c=np.unique(uv[ma].mean(1),axis=0,return_inverse=True,return_counts=True)
        print(k,'counts',len(center),'uv-span',uv.min((0,1)),uv.max((0,1)),'most',sorted(c.tolist(),reverse=True)[:6])
        print('free',[(dim,mar,int((~footprint(uv,4096,dim,mar)).sum())) for dim,mar in [(128,128),(64,64),(32,64),(32,32),(16,32),(16,16)]])
        colors=[]
        for role in ROLES:
            im=np.asarray(Image.open(folder/(base+'_'+role+'.png')))
            a,q=sample(im,center);b=np.rint(a).astype(int)
            print(role,im.shape,'colors',len(np.unique(b,axis=0)),'range3',np.ptp(q,axis=1).max(0),'norm mean',np.round(np.average(a,axis=0,weights=c),1))
            colors.append(b)
        cc=np.column_stack(colors);print('unique',len(np.unique(cc,axis=0)),flush=True)
if __name__=='__main__':
    study(Path(sys.argv[1]),Path(sys.argv[2]),json.load(open(sys.argv[3])))
