"""Two independent export placements and a dense roof perimeter test."""
from baker_edge import *
from bk_screen import plan
from edge_witness import low_line
from bk_level import xy,texture_a,opaque
from baker_stations import stations,probe
from baker_verify import study
from PIL import Image
def witness(d,e):
    p=xy(19.9,39.9,19.8,29.8,15.,1261,634)
    p=p[(p[:,0]>35.)|(p[:,1]>29.2)]
    out={}
    for label,sign in [('above',-1.),('below',1.)]:
        if sign==1.:
            # Record all undersides. Window masks participate in the test.
            p=p.copy();p[:,2]=-1.
        v=np.array([0.,0.,sign])
        a=readmesh(d,K,0)
        aa,z=opaque(a,texture_a(d,K,0),p,v,20.)
        data=[]
        for cur in (d,e):
            b=readmesh(cur,K,2)
            f,h=opaque(b,texture_a(cur,K,2),p,v,20.)
            hit=(aa>=0)&(f>=0);delta=abs(h[hit]-z[hit])
            worst=np.flatnonzero(hit)[np.argmax(delta)]
            data.append(dict(total=int(len(p)),matched=int(hit.sum()),lost=int(((aa>=0)&(f<0)).sum()),
                gained=int(((aa<0)&(f>=0)).sum()),over_50mm=int((delta>.05).sum()),
                over_400mm=int((delta>.4).sum()),maximum_m=round(float(delta.max()),7),
                mean_m=round(float(delta.mean()),8),near_far_faces=[int(aa[worst]),int(f[worst])],
                xy_m=p[worst,:2].round(7).tolist()))
        out[label]=dict(previous=data[0],current=data[1])
    assert not out['above']['current']['over_400mm'] and not out['above']['current']['lost']
    assert out['above']['current']['gained']<=out['above']['previous']['gained']
    print('perimeter',d.name,out,flush=True)
    return out
def validate(new,old,ref,paired):
    r=plan(ref,paired)
    prior=j(old/'index.json')[K]['final'];edited=j(new/'index.json')[K]['final']
    dif=[n for n in prior if prior[n]!=edited[n]]
    assert sorted(dif)==['BakerDining_LOD2.fbx']
    m=raw(old,K,2);u=raw(new,K,2)
    assert np.array_equal(m.q,u.q)
    assert np.max(abs(u.tri-final(raw(old,K,0),m,ref,paired)))<1.e-8
    roof=next(g for g in m.groups.values()if len(g)in (92,96))
    seat=np.flatnonzero(r.desc=='seat')
    hor=np.flatnonzero((r.desc=='horizontal')&(r.spans==5))
    assert len(seat)==50 and len(hor)==2
    translation=u.tri[hor]-m.tri[hor]
    assert np.max(abs(translation-translation[0,0]))<1.e-9 and abs(np.linalg.norm(translation[0,0])-.006)<1.e-6
    parts=np.flatnonzero(np.isin(r.desc,['fold','jamb','head','lintel','seat']))
    fixed=np.setdiff1d(np.arange(len(u.t)),np.r_[roof,parts,hor])
    assert np.array_equal(u.tri[fixed],m.tri[fixed]) and np.array_equal(u.n[fixed],m.n[fixed])
    q=readmesh(new,K,2);h=readmesh(old,K,2)
    assert np.array_equal(q.tri[fixed],h.tri[fixed]) and np.array_equal(q.uv,u.q)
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
    assert results[0]==results[1]
    return dict(perimeter=witness(old,new),sill_tests=low_line(old,new,ref),changed=dif,first='previous',second='candidate',values=results)
