from reg_close import *
from reg_panes import panes
from precision import orient
def inset(d,l,out,clearance=.00018):
    # Shift the boundary Z at each room by 0.18 mm to avoid a rounded
    # perimeter touching a cap. Retain all four UV corners and room cells.
    a=panes(d,l);t=a.tri.copy();z=t[:,:,2]
    for i,I in a.groups.items():
        old=z[I]
        below=old.min();above=old.max()
        assert above-below>.44
        z[I]=np.interp(old,[below,above],[below+clearance,above-clearance])
    assert (normal(t)*normal(a.tri)).sum(1).min()>.999999
    m=group(a)
    rec=a.write(out/'edits',np.arange(len(t)),t,a.q,flat(t),sections=m,eps=1.e-8)
    return t,dict(inset_mm=clearance*1000.,**rec)

def write_close(d,out):
    for l in (0,1,2):
        w,rec=inset(d,l,out);info={'window':rec}
        if l<2:
            a=asset(d,R,l)
            t,q,n,s=final(d,l)
            s.pop('original');s.pop('changed')
            for dtype in ('f2','f4'):
                h=orient(q.astype(dtype).astype('f8'))
                assert np.min(abs(h))>2.e-9 and (h*orient(q)>0).all(),(l,dtype,np.flatnonzero(abs(h)<2.e-9)[:20])
            r=classify(soup(t),soup(w));print('pane body edges',l,r)
            assert r['interior']==0
            main=a.write(out/'edits',np.arange(len(a.tri)),t,q,n,eps=1.e-8)
            info.update(body=main,corrections=s)
            print('closing',l,len(a.tri),len(t),main['delta_bytes'])
        savej(out/'records'/('repairs'+str(l)+'.json'),info)
