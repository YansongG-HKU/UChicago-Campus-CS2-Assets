"""Bake the authored near slats onto the coarser wall charts along the original planes."""
from bk_joinery import *
from palette import sample,encode
from PIL import Image
from scipy.ndimage import distance_transform_edt
LIDS=[0,1,13,14,15,16,17]
def bank(b,mid,far,write_all=False):
    cells=[]
    for j,(n,h,ix,width,o,R)in enumerate(frames(b.m)):
        keep=np.flatnonzero(np.isin(b.ref,ix))
        if not len(keep):
            assert j==13
            continue
        assert len(keep)==len(ix)
        src=b.m.q[b.ref[keep]]
        local=((b.t[keep]-o)@R)[:,:,:2]
        heights=local[:,:,1]
        high=heights.max()
        for bake in ([j in LIDS]if far else [False,True]if write_all and j in LIDS else [mid and j in LIDS]):
            if far:
                x=j%3*170;y=162+j//3*13;w=170;z=13
                U=local[:,:,0]/width
                # Spread roof-fold stations in their native order even at 512 px.
                span=np.unique(np.round(U,5))
                coords=np.rint(span*7)
                for i in range(len(coords)-2,-1,-1):coords[i]=min(coords[i],coords[i+1]-1)
                for i in range(1,len(coords)):coords[i]=max(coords[i],coords[i-1]+1)
                assert coords.min()>=0 and coords.max()<=7,(j,span,coords)
                a=10.-np.interp(np.round(U,5),span,coords)
                uv=np.stack([7.+np.rint(heights/high*156.*2.)/2.,a],axis=2)
            else:
                x=(18*66+118*LIDS.index(j))if bake else j*66
                y=1160;w=118 if bake else 66;z=864
                # Use UV directions consistent with the actual horizontal surfaces.
                U=local[:,:,0]/width
                span=np.unique(np.round(U,5))
                coords=np.rint(span*(w-16))
                for i in range(len(coords)-2,-1,-1):coords[i]=min(coords[i],coords[i+1]-1)
                u=8.+np.interp(np.round(U,5),span,coords)
                uv=np.stack([u,10.+np.rint(heights/high*844.)],axis=2)
            assert np.linalg.det(uv[:,1:]-uv[:,:1]).min()>0,(j,uv)
            cells.append(dict(span=j,slats=bake,ix=keep,uv=uv,window=(x,y,w,z),local=local,src=src,T=o,R=R))
    return cells
def charts(b,mid,far,q):
    for c in bank(b,mid,far):
        q[c['ix']]=(c['uv']+np.array(c['window'][:2]))/(512. if far else 2048.)
def prepare(d,b,far,paired):
    c=near(d,False,paired) if far else b
    out=bank(b,False,far,True)
    for cell in out:
        j=cell['span']
        x,y,w,z=cell['window']
        a,v=np.meshgrid(np.arange(w)+.5,np.arange(z)+.5)
        test=np.c_[a.ravel(),v.ravel(),np.ones(a.size)]
        local=np.zeros((len(test),2));src=local.copy()
        best=np.full(len(test),-1.e20)
        for tri,geo,uv in zip(cell['uv'],cell['local'],cell['src']):
            coeff=test@np.linalg.inv(np.c_[tri,np.ones(3)])
            accepted=coeff.min(1)>best
            best[accepted]=coeff.min(1)[accepted]
            local[accepted]=coeff[accepted]@geo
            src[accepted]=coeff[accepted]@uv
        _,index=distance_transform_edt((best<-.000001).reshape(z,w),return_indices=True)
        idx=np.ravel_multi_index(index,(z,w)).ravel()
        cell['surface']=src[idx]
        if not cell['slats']:continue
        # Include actual sloping rails on the upper bends. Average sub-samples vertically.
        R=cell['R'];T=cell['T']
        section=(c.desc=='slat')&(c.spans==j)
        assert section.any()
        profile=to_mesh((c.t[section]-T)@R)
        points=np.c_[local[idx],np.full(len(idx),.28)]
        step=cell['local'][:,:,1].max()/(156 if far else 844)
        hits=np.zeros(len(points));N=np.zeros(points.shape)
        direction=np.array([0.,0.,-1.])
        for jump in [-.375,-.125,.125,.375]:
            f,h,_=profile.cast(points+[0.,step*jump,0.],np.broadcast_to(direction,points.shape))
            ok=(f>=0)&(profile.n[f,2]>.001)
            N[ok]+=profile.n[f[ok]]
            hits[ok]+=1
        assert (hits>0).any(),j
        N/=np.maximum(hits[:,None],1.)
        cell['metal']=hits[:,None]/4.
        cell['normal']=N
    return out
def stroke(cells,t,img,role,aluminum,far):
    for c in cells:
        x,y,w,z=c['window']
        s=sample(img,c['surface'],role)
        if role=='Normal':
            s[:,:3]=s[:,:3]/127.5-1.
            if c['slats']:
                s[:,:3]=s[:,:3]*(1.-c['metal'])+c['normal']*c['metal']
            if far:s[:,:3]=s[:,[1,0,2]]*[1.,-1.,1.]
            s[:,:3]=127.5+127.5*s[:,:3]/np.maximum(np.linalg.norm(s[:,:3],axis=1)[:,None],.00001)
        elif c['slats']:s=s*(1.-c['metal'])+aluminum*c['metal']
        t[y:y+z,x:x+w]=encode(s).reshape(z,w,-1)
