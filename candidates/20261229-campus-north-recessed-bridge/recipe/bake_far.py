"""Reproject the authored far material to a smaller surface using metre-space correspondences."""
from pathlib import Path
import sys,re,math,traceback
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt
from PIL import Image
from review import save,j
from rays import Mesh,unit,vector,blend3,bary,basis
from replace_mesh import rewrite
from palette import sample,encode
from chart import area2
from ortho import raster
from components import topology
from charts_far import compact
from glass_metrics import measure
from texture_finish import encode_png
from uv_study import ROLES
from fbx_helpers import digest

def texels(q,S):
    p=q.reshape(-1,2)
    t=np.arange(len(p),dtype='i4').reshape(-1,3)
    z,ids=raster(np.column_stack([p*S,np.zeros(len(p))]),t,S)
    return ids[::-1].copy()
def reserve_gaps(q,S,margin=4):
    ids=texels(q,S)
    count=np.bincount(ids[ids>=0],minlength=len(q))
    y,x=np.where(ids>=0)
    # Allocate a real patch to every collapsed *pixel* footprint; this is independent
    # of testing UV area. Keep the original island where at least two centres survive.
    marginal=np.where(count<2)[0]
    if not len(marginal):return q,0
    region=np.zeros((S,S),bool)
    for i in range(len(q)):
        if count[i]<2:continue
        a=np.maximum(0,np.floor(q[i].min(0)*S).astype(int)-2)
        b=np.minimum(S,np.ceil(q[i].max(0)*S).astype(int)+2)
        region[a[1]:b[1],a[0]:b[0]]=True
    integral=np.pad(region.cumsum(0).cumsum(1),((1,0),(1,0)))
    for d in (24,16,12,8,6,5):
        h=np.arange(margin,S-d-margin,d)
        u,v=np.meshgrid(h,h)
        hits=integral[v+d,u+d]-integral[v,u+d]-integral[v+d,u]+integral[v,u]
        ok=hits==0
        if ok.sum()>=len(marginal):break
    if ok.sum()<len(marginal):raise ValueError('No protected UV slots')
    xy=np.column_stack([u[ok],v[ok]])[:len(marginal)]
    q=q.copy();q[marginal]=(xy[:,None]+d*np.array([[.205,.205],[.795,.205],[.205,.795]]))/S
    return q.astype('f4').astype('f8'),len(marginal)
def matches(v,t,old,tolerance=.00004):
    tri=v[t];q=old.tri
    d,j=cKDTree(q.mean(1)).query(tri.mean(1),k=min(6,len(q)))
    take=np.full(len(tri),-1,int);pos=np.full(len(tri),-1,int)
    a,b=np.where(d<=tolerance)
    for offset in [0,1,2]:
        equal=np.max(abs(tri[a]-np.roll(q[j[a,b]],offset,axis=1)),(1,2))<tolerance
        take[a[equal]]=j[a[equal],b[equal]]
        pos[a[equal]]=offset
    return take,pos
def nearest(old,points,ns):
    # Only used when rays miss a border or an almost vertical roof fold.
    # Evaluate closest points both in triangles' interior and on all three edges.
    model=cKDTree(old.tri.mean(1))
    n=min(24,len(old.t))
    segment=cKDTree(old.p[old.t].reshape(-1,3))
    def solve(x,normal):
        _,sel=model.query(x,k=n)
        _,corner=segment.query(x,k=12)
        sel=np.c_[sel,corner//3]
        tr=old.tri[sel]
        e=np.roll(tr,-1,axis=2)-tr
        d=x[:,None,None,:]-tr
        def dot(a,b):return (a*b).sum(-1)
        a=e[:,:,0];b=-e[:,:,2]
        aa=dot(a,a);bb=dot(b,b);ab=dot(a,b)
        ax=dot(a,d[:,:,0]);bx=dot(b,d[:,:,0])
        det=np.maximum(aa*bb-ab*ab,1.e-28)
        u=(bb*ax-ab*bx)/det;v=(aa*bx-ab*ax)/det
        w=np.stack([1.-u-v,u,v],2)
        invalid=(w<0).any(2)
        alpha=(dot(e,d)/dot(e,e).clip(1e-27)).clip(0.,1.)
        err=d-alpha[:,:,:,None]*e
        j=dot(err,err).argmin(2)
        ix,iy=np.where(invalid);jj=j[ix,iy]
        w[ix,iy]=0.
        w[ix,iy,jj]=1-alpha[ix,iy,jj]
        w[ix,iy,(jj+1)%3]=alpha[ix,iy,jj]
        w=w.clip(0.,1.)
        w=w/w.sum(2,keepdims=True).clip(1e-10)
        y=np.einsum('nki,nkij->nkj',w,tr)
        dist=np.linalg.norm(x[:,None]-y,axis=2)
        mismatch=1.-dot(old.n[sel],normal[:,None])
        best=np.argmin(dist+.25*mismatch,axis=1);ix=np.arange(len(x))
        return sel[ix,best],dist[ix,best],w[ix,best]
    parts=[solve(points[i:i+3000],ns[i:i+3000]) for i in range(0,len(points),3000)]
    return [np.concatenate(z) for z in zip(*parts)]
def project_old(old,points,n):
    idx,d,w=old.closest(points,n,cutoff=1.2,angle=.52)
    miss=(idx<0)|(abs(d)>.6)
    if miss.any():
        idx[miss],d[miss],w[miss]=nearest(old,points[miss],n[miss])
    assert np.min(idx)>=0
    return idx,abs(d),w,miss
def framing(m,q,idx,w,normals):
    frames=basis(m.tri,q)
    n=unit(blend3(normals[idx],w))
    ref=frames[idx,0]
    bad=np.sum(n*frames[idx,2],axis=1)<.1
    n[bad]=frames[idx[bad],2]
    tx=unit(ref-n*(n*ref).sum(1,keepdims=True))
    ty=unit(np.cross(n,tx))*np.sign(area2(q)[idx,None])
    return np.stack([tx,ty,n],axis=1)
def sample_correspondence(src,dst,take,roll,pix,s):
    yy,xx=np.where(pix>=0);faces=pix[yy,xx];xy=np.column_stack([xx+.5,s-yy-.5])/s
    w=bary(dst.uv[faces],xy)
    b=take[faces];wb=w.copy()
    for i in range(3):
        selected=roll[faces]==i
        wb[selected]=np.roll(w[selected],-i,axis=1)
    comp=b<0
    dist=np.zeros(len(w));fall=np.zeros(len(w),bool)
    if comp.any():
        pos=blend3(dst.tri[faces[comp]],w[comp])
        b[comp],dist[comp],wb[comp],fall[comp]=project_old(src,pos,dst.n[faces[comp]])
    uv=src.sample(b,wb)
    assert np.isfinite(uv).all()
    diag=dict(samples=len(uv),original_triangle_samples=int((~comp).sum()),nearest_fallback=int(fall.sum()),
              distance_m_p50_p90_p99_max=np.percentile(dist,[50,90,99,100]).round(5).tolist(),
              source_distant_fraction=round(float((dist>.25).mean()),7),
              source_opposed_fraction=round(float(((src.n[b]*dst.n[faces]).sum(1)<-.05).mean()),7))
    return uv,faces,w,b,wb,diag
def corner_shading(old,original,now,idx,roll):
    n=np.repeat(now.n[:,None,:],3,axis=1)
    for i in range(3):
        exact=roll==i
        n[exact]=np.roll(original[idx[exact]],i,axis=1)
    # Carry smooth shading across actual curved surfaces when all sampled normals
    # remain compatible. Keep hard corners hard on the reconstructed planar walls.
    novel=idx<0
    if novel.any():
        weights=np.eye(3)*.992+.008/3
        p=(weights@now.tri[novel]).reshape(-1,3)
        fn=np.repeat(now.n[novel],3,0)
        jx,d,w,_=project_old(old,p,fn)
        estimate=unit(blend3(original[jx],w))
        varying=np.min(np.einsum('ijk,ik->ij',original[jx],old.n[jx]),axis=1)<.997
        ok=(np.sum(estimate*fn,axis=1)>.88)&(d<.4)&varying
        a=n[novel].reshape(-1,3)
        a[ok]=estimate[ok];n[novel]=a.reshape(-1,3,3)
    bad=(np.sum(n*now.n[:,None],axis=2)<.015).any(1)
    n[bad]=now.n[bad,None]
    return unit(n)
def recolor(role,im,uv,frames):
    color=sample(im,uv,role)
    if role=='Normal':
        local=color[:,:3]/127.5-1.
        local[:,2]=np.abs(local[:,2])
        old,new=frames
        global_n=np.einsum('ni,nij->nj',unit(local),old)
        local=np.einsum('nj,nij->ni',global_n,new)
        local[:,2]=np.maximum(local[:,2],.12)
        color[:,:3]=(unit(local)+1.)*127.5
    return encode(color)
def texture(srcpath,out,stem,old,original,body,shade,idx,roll,s,padding=7,alternate=None):
    idxmap=texels(body.uv,s)
    count=np.bincount(idxmap[idxmap>=0],minlength=len(body.t))
    assert count.min()>0,('islands',count.min(),int((count==0).sum()))
    uv,ff,w,b,wb,diag=sample_correspondence(old,body,idx,roll,idxmap,s)
    diag['minimum_texels']=int(count.min())
    frames=framing(old,old.uv,b,wb,original),framing(body,body.uv,ff,w,shade)
    second=None
    if alternate:
        mid,n1=alternate
        x=blend3(body.tri[ff],w)
        y0=blend3(old.tri[b],wb)
        D=np.linalg.norm(x-y0,axis=1)
        dot=(old.n[b]*body.n[ff]).sum(1)
        q=np.flatnonzero((D>.015)|(dot<.82))
        if len(q):
            mi,dm,bm=mid.closest(x[q],body.n[ff[q]],cutoff=1.2,angle=.62)
            close=(mi>=0)&((np.abs(dm)+.008<D[q])|((dot[q]<.85)&(abs(dm)<.22)))
            use=q[close]
            if len(use):
                u,v=mi[close],bm[close]
                assert abs(area2(mid.uv[u])).min()>1.e-12
                second=use,mid.sample(u,v),(framing(mid,mid.uv,u,v,n1),frames[1][use])
                D[use]=abs(dm[close])
                dot[use]=(mid.n[u]*body.n[ff[use]]).sum(1)
                diag['from_lod1_samples']=int(len(use))
                diag['from_lod1_distance_p90']=round(float(np.percentile(D[use],90)),6)
        # Van Pelt's intermediate piers are raised 30–35 cm above the infill.
        # A nearest-surface transfer picks the flat old wall instead. For the
        # coplanar wall regions only, trace from outside down to the actual mid facade.
        if 'VanPeltLibrary' in stem and '--pilasters' in sys.argv:
            norm=body.n[ff];coinc=((np.abs(np.abs(x[:,0])-68.)<.0001)&(abs(norm[:,0])>.999))|((np.abs(np.abs(x[:,1]-1.)-17.)<.0001)&(abs(norm[:,1])>.999))
            q=np.flatnonzero(coinc&(x[:,2]>4.8)&(x[:,2]<22.0))
            hitid,dist,bary=mid.cast(x[q]+.5*norm[q],-norm[q])
            ok=(hitid>=0)&(dist<.503)&((mid.n[hitid]*norm[q]).sum(1)>.97)
            use=q[ok];u=hitid[ok];v=bary[ok]
            if second is not None:
                free=~np.isin(second[0],use);use0=second[0][free]
                uv0=second[1][free];f0=second[2][0][free]
                use=np.r_[use0,use]
                uv1=np.vstack([uv0,mid.sample(u,v)])
                f1=np.concatenate([f0,framing(mid,mid.uv,u,v,n1)])
            else:
                uv1=mid.sample(u,v);f1=framing(mid,mid.uv,u,v,n1)
            second=use,uv1,(f1,frames[1][use])
            D[q[ok]]=abs(dist[ok]-.5)
            dot[q[ok]]=(mid.n[u]*norm[q[ok]]).sum(1)
            diag['facade_rays']=int(len(q))
            diag['visible_pier_and_wall_hits']=int(ok.sum())
            diag['from_lod1_samples']=int(len(use))
        if '--facade' in sys.argv:
            from facade_cast import relief
            use,u,v,distance,diag['relief']=relief(stem,x,body.n[ff],mid)
            D[use]=distance
            dot[use]=(mid.n[u]*body.n[ff[use]]).sum(1)
            uv1=mid.sample(u,v);f1=framing(mid,mid.uv,u,v,n1)
            if second is not None:
                free=~np.isin(second[0],use)
                use=np.r_[second[0][free],use]
                uv1=np.vstack([second[1][free],uv1])
                f1=np.concatenate([second[2][0][free],f1])
            second=use,uv1,(f1,frames[1][use])
            diag['from_lod1_samples']=int(len(use))
        diag['final_distance_gt25cm_fraction']=round(float(np.mean(D>.25)),7)
        diag['final_opposed_fraction']=round(float(np.mean(dot<-.05)),7)
    hit=idxmap>=0
    d,indices=distance_transform_edt(~hit,return_indices=True)
    border=(~hit)&(d<=padding)
    y,x=indices[:,border]
    details={}
    for role in ROLES:
        fn=stem+'_'+role+'.png'
        input_file=srcpath/fn
        src=np.asarray(Image.open(input_file))
        pixels=np.zeros((s,s,src.shape[2]),'u1')
        if role=='Normal':pixels[:,:,:3]=[128,128,255]
        rgb=recolor(role,src,uv,frames)
        if second is not None:
            use,uv1,pair=second
            mat=np.asarray(Image.open(srcpath/(stem[:-5]+'_'+role+'.png')))
            alt_rgb=recolor(role,mat,uv1,pair)
            channels=min(alt_rgb.shape[1],rgb.shape[1])
            rgb[use,:channels]=alt_rgb[:,:channels]
        pixels[hit]=rgb
        pixels[border]=pixels[y,x]
        if role=='Normal':assert pixels[:,:,2].min()>=127
        raw=encode_png(input_file.read_bytes(),pixels)
        out.mkdir(exist_ok=True,parents=True)
        (out/fn).write_bytes(raw)
        details[role]=dict(sha=digest(out/fn),delta_bytes=len(raw)-input_file.stat().st_size,original_size=len(src),side=s)
    diag.update(padding=padding,roles=details)
    return diag
def bake(root,k,row,v,t,dest,side=None,uv_mode='fresh',dual=False):
    stem=row['base']+'_LOD2';nm=stem+'.fbx'
    src=root/'staged'/k/nm
    file=root/'cache'/k/(nm+'.npz')
    old=Mesh.read(file);original=np.load(file)['n'].astype('f8')
    idx,roll=matches(v,t,old)
    body=Mesh(v,t)
    shade=corner_shading(old,original,body,idx,roll)
    rep=dict(original_faces=len(old.t),reduced_faces=len(t),same_triangle_count=int((idx>=0).sum()))
    if uv_mode=='native':
        assert np.min(idx)>=0
        q=np.zeros((len(idx),3,2))
        for i in range(3):
            m=roll==i;q[m]=np.roll(old.uv[idx[m]],i,axis=1)
        rep['native']=True
    else:
        if not side:side=Image.open(src.with_name(stem+'_BaseColor.png')).size[0]
        assert side in (512,1024)
        if '--pupin' in sys.argv:
            from pupin_atlas import charts
            q,details=charts(v,t,side)
        else:q,details=compact(v,t,side,6)
        q,n=reserve_gaps(q,side)
        for uv in [q,q.astype('f2').astype('f8')]:
            quality=measure(uv)
            assert not quality['small'] and not quality['intersections'],quality
        details.update(small_reallocated=n,fp16=quality,final=measure(q))
        body.uv=q
        alt=None
        if dual:
            f1=root/'cache'/k/(row['base']+'_LOD1.fbx.npz')
            alt=Mesh.read(f1),np.load(f1)['n'].astype('f8')
        rep.update(atlas=details,reproject=texture(src.parent,dest/k,stem,old,original,body,shade,idx,roll,side,alternate=alt))
    target=dest/k/nm
    rep['model']=rewrite(src,file,target,v,t,q,shade)
    return rep
def run(root,geo,out,rx):
    rows=j(root/'index.json')
    for k,row in sorted(rows.items()):
        f=geo/(k+'.npz')
        dest=out/'records'/(k+'.json')
        if not f.is_file() or not re.search(rx,k) or dest.is_file():continue
        try:
            with np.load(f) as d:v=d['p'];t=d['t']
            rep=bake(root,k,row,v,t,out/'edits',dual='--mid' in sys.argv)
            save(dest,rep)
            print(k,len(t),rep['reproject']['source_distant_fraction'],rep['reproject']['source_opposed_fraction'],
                sum(z['delta_bytes'] for z in rep['reproject']['roles'].values()),flush=True)
        except Exception as ex:
            print('ERROR',k,ex,flush=True);traceback.print_exc();raise
if __name__=='__main__':run(*map(Path,sys.argv[1:4]),sys.argv[4])
