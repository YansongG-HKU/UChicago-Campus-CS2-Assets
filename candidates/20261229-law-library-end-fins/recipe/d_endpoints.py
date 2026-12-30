"""Preserve outer folded-facade stiles at LOD2. Combine only adjacent continuous plinth triangles."""
from geo import *
from building_parts import solid
from roof_atlas import ROLES,texture
from texture_finish import encode_png
from png_lossless import compact
from PIL import Image,ImageDraw
from scipy.ndimage import maximum_filter
from edge_class import classify
from support_scan import clusters
import shapely as sh
K=key('DAngeloLawLibrary')
def run(root,out):
    a=asset(root,K,2);b=asset(root,K,1)
    assert len(a.t)==486 and len(b.t)==3110
    # One combined flat plinth front. Leave the original 302 x 31 px upper chart in place,
    # use its free margin to add 4.1892 px of stone and keep the 8.37838 texel/m scale.
    wall=[0,4,8,9]
    assert np.max(abs(a.tri[wall][:,:,1]+19))<.00001
    assert np.allclose(normal(a.tri[wall]),[0,-1,0])
    w=a.tri[wall[:2]].copy()
    low=a.tri[wall][:,:,2].min()
    w[w[:,:,2]<1.,2]=low
    q=a.q[:][wall[:2]].copy()
    vmin=(435.-31.*.5/3.7)
    q[w[:,:,2]<1.,1]=vmin/1024
    assert np.isclose(sh.union_all(sh.polygons(a.tri[wall][:,:,[0,2]])).area,sh.union_all(sh.polygons(w[:,:,[0,2]])).area)
    # Restore both extremal fins directly from the existing middle LOD plan and top.
    t=[w];maps=[q];record={}
    for side in [-1,1]:
        center=np.array([21.55*side,-6.05])
        ids=[g for g,ix in b.groups.items()if len(ix)==12 and np.linalg.norm(b.tri[ix].mean((0,1))[:2]-center)<.001]
        assert len(ids)==1
        ix=b.group(*ids);lo,hi=bounds(b.tri[ix])
        low,high=lo[2],hi[2]
        assert abs(low-4.496)<.0001 and abs(high-21.47)<.0001
        x=hi[0]if side>0 else lo[0]
        x0=lo[0]if side>0 else hi[0]
        p=[(x,lo[1]),(x,hi[1]),(x0,(lo[1]+hi[1])/2)]
        s=solid(p,low,high);t.append(s)
        record[str(side)]=dict(donor=int(ids[0]),low=lo.tolist(),high=hi.tolist(),profile=p)
        # Explicit separate cap and reveal charts with six-pixel gutters.
        uv=np.array([[[0,0],[6,0],[0,6]],[[0,0],[6,0],[0,6]]],float)
        uv[0]+=[836+side*32,177];uv[1]+=[856+side*32,177]
        plane=np.array([[[0,0],[4,0],[4,64]],[[4,64],[0,64],[0,0]]],float)
        maps.append(np.vstack([uv]+[plane+[834+side*32+j*18,198]for j in range(3)])/1024)
    # No existing island, including roof charts, may lie in the metal texture rectangle.
    own=Image.new('L',(1024,1024))
    for row in a.q*1024:ImageDraw.Draw(own).polygon(list(map(tuple,row)),fill=1)
    region=np.zeros_like(np.array(own));region[171:269,795:918]=1
    assert not (maximum_filter(np.array(own),size=9)*region).any()
    updated=np.zeros_like(region);updated[427:435,325:635]=1
    assert not (np.array(own)*updated).any()
    dst=out/'edits'/K;dst.mkdir(parents=True,exist_ok=True)
    specs={}
    for role in ROLES:
        path=texture(a,role)
        m=np.asarray(Image.open(texture(b,role)))[::-1]
        u=b.q[ix]*len(m)
        x0,y0=u.min((0,1)).round().astype(int);x1,y1=u.max((0,1)).round().astype(int)
        mat=m[y0:y1,x0:x1];color=mat[0,0];assert (mat==color).all()
        old=np.asarray(Image.open(path));assert len(old)==1024
        y=old[::-1].copy();y[region>0]=color
        src=y[899:903,808:1013].copy()
        # Preserve both material roles across the old seam and clamp the border.
        crop=np.array(Image.fromarray(src).resize((302,4),Image.Resampling.BILINEAR))
        y[427:435,325:635]=np.pad(crop,((4,0),(4,4),(0,0)),mode='edge')
        if not np.array_equal(y[::-1],old):
            data=compact(encode_png(path.read_bytes(),y[::-1]),4)
            (dst/path.name).write_bytes(data)
            specs[role]=dict(color=color.tolist(),bytes=len(data),modified=int((y[::-1]!=old).any(2).sum()))
    t=np.vstack(t);maps=np.vstack(maps)
    alltri=np.r_[np.delete(a.tri,wall,axis=0),t]
    assert len(alltri)==500
    shape=Mesh(alltri.reshape(-1,3),np.arange(alltri.size//3).reshape(-1,3))
    status=classify(shape,readmesh(root,K,2,'_Win'))
    print(status,flush=True)
    support=clusters(alltri)
    print(support[0]['above'],support[0]['high_big'],flush=True)
    info=a.write(out/'edits',wall,t,maps,flat(t),eps=1e-9)
    savej(out/'records'/(K+'.json'),dict(extremes=record,join=wall,chart_lower=vmin,channels=specs,glass_test=status,contact=support,export=info))
if __name__=='__main__':run(*map(P,sys.argv[1:]))
