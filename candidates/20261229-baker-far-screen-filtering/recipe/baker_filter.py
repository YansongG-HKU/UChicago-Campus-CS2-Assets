"""Control distant mask coverage by moving only far screen charts.
Geometry, authored tangent frames, full atlas size and every colour channel are fixed."""
from baker_layout import plan,layout
from baker_stations import stations,probe
from baker_balance import fit
from baker_verify import study
from bk_joinery import *
from surface import indexed,map_uv,write
from texture_finish import encode_png
from png_lossless import compact
from PIL import Image
from hashlib import sha256
from scipy.ndimage import maximum_filter
import io
def recut(start,ref,outputs,paired=False):
    m=raw(start,K,2)
    r=plan(ref,paired)
    assert np.max(abs(m.tri-r.t))<.00001
    q,A,_,entries=layout(r,True)
    rows=np.sort(np.concatenate([t['faces']for t in entries]))
    assert len(entries)==23 and len(rows)==46
    changed=np.flatnonzero((m.q!=q).any((1,2)))
    assert set(changed)<=set(rows)and len(changed)
    assert np.array_equal(q[rows],q[rows].astype('f2').astype('f8'))
    dest=outputs/'edits'/K;dest.mkdir(parents=True,exist_ok=True)
    indexed(m.g,'LayerElementUV/UV','LayerElementUV/UVIndex',q)
    assert np.array_equal(map_uv(m.g),q)
    write(m.root,m.version,dest/m.f.name)
    src=m.f.with_name(m.f.stem+'_BaseColor.png')
    old=np.array(Image.open(src))[::-1].copy()
    assert old.shape==(512,512,4)
    assert (old[244:,:,:3]==old[245,325,:3]).all()
    v=old[:,:,3].copy()
    assert np.array_equal(v[:244],A[:244])
    sites,S,n=stations(r,q)
    B=fit(A,sites,S,.514,112,2,2.,1.)
    assert (B[A>=128]==A[A>=128]).all()
    region=B!=A
    assert B[region].max()<=112 and not np.any(maximum_filter(A>=128,3,mode='wrap')[region])
    old[:,:,3]=B
    img=compact(encode_png(src.read_bytes(),old[::-1]),1)
    assert np.array_equal(np.array(Image.open(io.BytesIO(img)))[::-1],old)
    with (dest/src.name).open('xb')as f:f.write(img)
    data=dict(changed_faces=changed.tolist(),layout=entries,affected_coverage_pixels=int(region.sum()),
             peak_adjusted_alpha=int(B[region].max()),old_bytes=src.stat().st_size,new_bytes=len(img),
             fbx=sha256((dest/m.name).read_bytes()).hexdigest(),texture=sha256(img).hexdigest())
    label='assembly'if paired else 'standalone'
    savej(outputs/'records'/K/(label+'.json'),data)
    print(label,len(changed),data['affected_coverage_pixels'],data['old_bytes'],data['new_bytes'],flush=True)
def validate(new,old,ref,paired):
    r=plan(ref,paired)
    prior=j(old/'index.json')[K]['final'];edited=j(new/'index.json')[K]['final']
    dif=[n for n in prior if prior[n]!=edited[n]]
    assert sorted(dif)==['BakerDining_LOD2.fbx','BakerDining_LOD2_BaseColor.png']
    m=raw(old,K,2);u=raw(new,K,2)
    assert np.array_equal(m.tri,u.tri) and np.array_equal(m.n,u.n) and np.array_equal(m.t,u.t)
    q=readmesh(new,K,2);h=readmesh(old,K,2)
    assert np.array_equal(q.tri,h.tri) and np.array_equal(q.uv,u.q)
    results=[]
    for d,x in [(old,h),(new,q)]:
        fn=d/'staged'/K/'BakerDining_LOD2_BaseColor.png'
        img=np.array(Image.open(fn))[::-1]
        if d==old:orig=img.copy()
        else:assert np.array_equal(img[:,:,:3],orig[:,:,:3])
        A=img[:,:,3];sites,S,n=stations(r,x.uv,129)
        screen=[]
        for f in (1,2,4,8):
            for quant in (False,True):
                scores=probe(A,sites,f,quant)
                bars=scores[S].min(1);gaps=scores[~S].max(1)
                if d==new:assert min(bars)>.505 and max(gaps)<.48,(f,min(bars),max(gaps))
                screen.append(dict(scale=f,integer_mip=quant,bars=len(bars),bays=len(gaps),stations_per_member=129,bar_low=round(float(bars.min()),7),gap_high=round(float(gaps.max()),7),
                     bar_failures=int(np.sum(bars<.5)),occluded_openings=int(np.sum(gaps>=.5))))
        profiles=study(r,x.uv,A,n=3997,rows=41)
        v=np.array(list(profiles.values()))
        if d==new:assert not v[:,:,4].any(),[(k,i,t)for k,g in profiles.items()for i,t in enumerate(g)if t[4]][:8]
        summary=[]
        for i in range(4):
            g,w,c=v[:,i,:3].sum(0)
            summary.append(dict(pixel_width=512//(2**i),measured=int(g),drawn=int(w),intersection=int(c),iou=round(float(c/(g+w-c)),7),rows_with_wrong_bar_count=int(v[:,i,4].sum()),
                width_ratio=round(float(w/g),7),max_strip_ratio=round(float(np.max(v[:,i,1]/v[:,i,0])),7)))
        results.append(dict(samples=screen,summary=summary,counts=profiles))
    return dict(changed=dif,first='previous',second='candidate',values=results)
if __name__=='__main__':
 d=P(sys.argv[1])
 for tag,v in (('after',False),('paired-after',True)):
    recut(d/tag,d/'before',P(sys.argv[2])/(tag+'-map'),v)
