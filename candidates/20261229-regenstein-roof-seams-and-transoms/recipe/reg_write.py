"""Write only the two local corrections and three sets of re-trimmed panes, then bake the new far shell."""
from reg_strip import *
from reg_masonry import edit
from reg_atlas import Regenstein
from sharp_shell import sharp
from building_parts import store
def write_primary(d,out):
    for l in (0,1):edit(d,out,l)
    t,v,q,g,trim=clip(d)
    T,Q,G,bars=rails(d,t,q,g)
    values={}
    for l,xyz,uv in [(0,T,Q),(1,t,q),(2,v,q)]:
        w=panes(d,l)
        for dtype in ('f2','f4'):
            h=orient(uv.astype(dtype).astype('f8'))
            assert np.min(abs(h))>2.e-9 and (h*orient(uv)>0).all(),(l,dtype,np.flatnonzero(abs(h)<2.e-9)[:20])
        rec=w.write(out/'edits',np.arange(len(w.t)),xyz,uv,flat(xyz),sections=(G if l==0 else g),eps=1.e-8)
        values[str(l)]=rec
        print('window',l,len(w.t),len(xyz),rec['delta_bytes'],flush=True)
    savej(out/'records'/'windows.json',dict(windows=values,shared_trim=trim,rails=bars))
def body(d,mid,out):
    t=store(out,R,model(d));sharp(out,R)
    assert len(t)==499
    b=soup(t)
    assert not test(b)['same']['count'] and not clusters(t,(.001,))[0]['above']
    tr=Regenstein(mid,out/'geo',out,R,1024,5)
    tr.unwrap();tr.project();tr.export();tr.report()
