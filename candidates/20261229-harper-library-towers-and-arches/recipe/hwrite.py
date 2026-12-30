"""Write the re-seated bodies and the common pane layout deterministically."""
from hanchors import *
from surface import flat
def publish(d,l,out,x,q,y,u,ops):
    b=asset(d,A,l);w=windows(d,l)
    assert len(x)==len(q)and len(y)==len(u)
    for v in [q,u]:
        s=orient(v.astype('f4').astype('f8'))
        h=orient(v.astype('f2').astype('f8'))
        assert (abs(s)>2.e-9).all() and (abs(h)>2.e-9).all() and (s*h>0).all()
    a0=b.write(out/'edits',np.arange(len(b.t)),x,q,flat(x),eps=1.e-8)
    a1=w.write(out/'edits',np.arange(len(w.t)),y,u,flat(y),eps=1.e-8)
    print(l,len(x),len(y),a0['delta_bytes'],a1['delta_bytes'],flush=True)
    savej(out/'records'/('assembly'+str(l)+'.json'),dict(body=a0,windows=a1,details=ops))
