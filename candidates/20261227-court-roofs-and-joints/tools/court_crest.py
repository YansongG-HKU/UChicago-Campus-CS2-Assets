"""Bake the four six-slot parapets, reinstate the real sill below the passage, and join tower sides cleanly."""
from court_finish import *
import court_facing
from ortho import raster
from palette import sample,encode,srgb_decode,srgb_encode
from texture_finish import encode_png
from uv_study import ROLES
from PIL import Image
from ida_join import tri4
def revise5(root,src,out):
    row=j(root/'index.json')[K]
    p,t=mesh(src/(K+'.npz'));T=p[t].copy();n=normal(T)
    # The 28.25 to 28.30 overlap is 5 cm around all faces. Use one
    # continuous facade per side. Preserve the exact raised coping edges.
    mask=np.zeros(len(t),bool);wall=[]
    for axis,val,sign,start,end in [(0,-39.3,-1,25.,36.),(0,-30.1,1,25.,36.),(1,25.,-1,-39.3,-30.1),(1,36.,1,-39.3,-30.1)]:
        sel=(np.max(abs(T[:,:,axis]-val),1)<.0002)&(n[:,axis]*sign>.999)&(T[:,:,2].min(1)>15.29)&(T[:,:,2].max(1)>28.2)&(np.ptp(T[:,:,1-axis],1)>8.8)
        assert sel.sum()==4
        mask|=sel
        def point(x,z):return [x,val,z]if axis==1 else [val,x,z]
        wall.extend(tri4(point(start,15.3),point(end,15.3),point(end,29.75),point(start,29.75),np.eye(3)[axis]*sign))
    for tier in [0,1]:
        ref=data(root/'cache',K,row['base'],tier)[0]
        pts=np.array([[x,y,1.14]for x in (6.05,6.55)for y in (19.575,21.875)])
        assert cKDTree(ref.p).query(pts)[0].max()<.0002
    # Real top and two exposed sides. Ends butt against the measured piers.
    sill=box([6.05,19.575,0.],[6.55,21.875,1.14])
    q=sill[0][sill[1]];z=normal(q);q=q[(z[:,2]>.99)|(abs(z[:,0])>.99)]
    assert len(q)==6
    # Close the rear of the two raised entrance roofs at their actual
    # bearing. Only the triangular tip above the main ridge is visible.
    rear=[]
    for ax,a0,a1 in [(1,36.18,30.),(0,-48.18,-42.)]:
        ids=np.where((np.max(abs(T[:,:,ax]-a0),1)<.0003)&(T[:,:,2].max(1)>23.99)&(T[:,:,2].max(1)<24.01)&(abs(n[:,ax])>.99))[0]
        assert len(ids)==1
        u=T[ids[0],::-1].copy();u[:,ax]=a1;rear.append(u)
    v,t=tris([T[~mask],np.stack(wall),q,np.stack(rear)])
    print('wall joins',mask.sum(),len(t),topology(v,t))
    d=j(src/(K+'.json'));d.update(exposed_sill_z=1.14,joined_tower_faces=len(wall),portal_ends=len(rear),output_faces=len(t))
    save(out/(K+'.json'),d);write_geo((v,t),out/(K+'.npz'))
def stamp(root,out,model,q,old):
    row=j(root/'index.json')[K];stem=row['base'];r=root/'staged'/K;dst=out/'edits'/K
    b=data(root/'cache',K,stem,1)[0]
    F=model.tri;n=model.n
    original=np.vstack([q,old.uv]).reshape(-1,2)
    occ=raster(np.c_[original*512,np.ones(len(original))],np.arange(len(original)).reshape(-1,3),512)[1]>=0
    samples=[]
    for ax,span,face,x0,wid in [(0,[25.,36.],-39.3,9,88),(1,[-39.3,-30.1],25.,110,92),(2,[-39.1,-30.3],28.375,216,31)]:
        if ax<2:
            axes=[1-ax,2];low=np.array([span[0],15.3]);high=np.array([span[1],29.75]);H=14.45*(6 if ax==0 else 8)/1.03
            sel=(abs(n[:,ax])>.999)&(abs(F[:,:,2].max(1)-29.75)<.0003)&(abs(F[:,:,2].min(1)-15.3)<.0003)
            assert sel.sum()==4
        else:
            axes=[0,1];low=np.array([span[0],25.2]);high=np.array([span[1],35.8]);H=42
            sel=(n[:,2]>.999)&(abs(F[:,:,2].min(1)-28.375)<.0002)
            assert sel.sum()==2
        # Place the measured 1.03 m dark indent between exact texel boundaries.
        # The hit positions, light colour, map dimensions and slot spacing are fixed.
        y0=(473 if ax==0 else 503)-(29.58-15.3)*H/14.45 if ax<2 else 392.
        dims=np.array([wid,H]);origin=np.array([x0 if ax else x0-.4,y0])
        q[sel]=(origin+(F[sel][:,:,axes]-low)*dims/(high-low))/512
        Y,X=np.mgrid[int(y0)-5:int(np.ceil(y0+H))+5,x0-5:x0+wid+5];Y=Y.ravel();X=X.ravel()
        assert not np.any(occ[Y,X])
        charts=[]
        for dx in [.125,.375,.625,.875]:
          for dy in [.125,.375,.625,.875]:
            xy=low+(high-low)*np.clip((np.c_[X+dx,Y+dy]-origin)/dims,.002,.998)
            P=np.zeros((len(X),3));P[:,axes]=xy
            # Project from just outside the slot trim. Omit projecting
            # roofs and corner finials, not the body-shadow details.
            P[:,ax]=face+(.025 if ax==2 else -.074)
            D=np.zeros_like(P);D[:,ax]=-1. if ax==2 else 1.
            idx,h,W=b.cast(P,D)
            assert (idx>=0).all() and h.max()<.23,(ax,h.max())
            charts.append(b.sample(idx,W))
        samples.append((Y,X,charts))
    rec={}
    for role in ROLES:
        name=stem+'_LOD2_'+role+'.png';src=r/name
        a=np.array(Image.open(src));before=a.copy();source=np.asarray(Image.open(r/(stem+'_'+role+'.png')))
        for Y,X,charts in samples:
            if role=='Normal':continue
            colors=[]
            for maps in charts:
                values=sample(source,maps,role)
                if role=='BaseColor':values[:,:3]=srgb_decode(values[:,:3])
                colors.append(values)
            z=np.mean(colors,0)
            if role=='BaseColor':z[:,:3]=srgb_encode(z[:,:3])
            a[511-Y,X]=encode(z)
        change=np.any(a!=before,2)
        rec[role]=dict(changed=int(change.sum()),old_body_hit=int((change[::-1]&occ).sum()),old_bytes=src.stat().st_size)
        if change.any():
            raw=encode_png(src.read_bytes(),a);(dst/name).write_bytes(raw)
            rec[role]['new_bytes']=len(raw)
    print(rec);return rec
def run5(root,src,tmp,geo,out):
    revise5(root,src,tmp)
    court_facing.run(root,tmp,geo,out,lambda m,q,r:stamp(root,out,m,q,r))
if __name__=='__main__':run5(*map(Path,sys.argv[1:]))
