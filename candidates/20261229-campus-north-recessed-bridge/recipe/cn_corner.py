"""Carry the bridge and coping junctions through all three levels using the existing charts."""
from cn_shell import *
from surface import set_uv,write,replace,tangent_data,tangent_basis,digest,indexed,field
from plane_clip import sign_ok
from collections import Counter
from guard8 import unsafe
def cut(m):
    keep=m.tri.copy()
    idx=[1560,2558,2580,2602]
    ids=m.group(*idx)
    for i in idx:
        q=m.groups[i]
        x=keep[q].copy()
        if i==1560:
            assert np.max(abs(x[:,:,2].min()-7.58))<.00003
            x[:,:,2][x[:,:,2]<8.]=7.80010
        else:
            assert np.max(abs(x[:,:,2].max()-34.84))<.00003
            x[:,:,2][x[:,:,2]>34.5]=34.27990
        keep[q]=x
    return keep,ids,idx
def adjust(m,out,original):
    t,ids,idx=cut(m)
    q=m.q.copy()
    # The UV maps coincide on near, middle and far. A local affine crop on the original
    # near chart preserves the texel centres on every surviving part of each opening.
    if original is not None:q[ids]=original[ids]
    else:
        for i in idx:
            ll=m.groups[i];T=m.tri[ll];Q=q[ll];c=T.mean((0,1));a=normal(T)[0];v=np.cross([0.,0.,1.],a)
            def P(t):
                return np.stack([(t-c)@v,t[:,:,2]-c[2],np.ones(t.shape[:2])],axis=2)
            J=P(T).reshape(-1,3);M=np.linalg.lstsq(J,Q.reshape(-1,2),rcond=None)[0]
            assert np.max(abs(J@M-Q.reshape(-1,2)))<1.e-7
            changed=(abs(t[ll]-T)>.00005).any(2)
            Q[changed]=(P(t[ll])@M)[changed];q[ll]=Q
    assert not unsafe(q).any() and sign_ok(q)
    p=m.p.copy();p[m.t[ids]]=t[ids]
    assert np.array_equal(p[m.t],t)
    g=m.g
    assert np.max(abs(normal(t)-normal(m.tri)))<.00007
    replace(g,'Vertices',p@m.inv)
    set_uv(g,ids,q[ids])
    if tangent_data(g):
        layers=tangent_data(g)
        for (k,u),basis in zip(layers,tangent_basis(t[ids],q[ids],m.n[ids])):
            u[ids]=basis@m.inv
            replace(g,k,u)
    path=out/'edits'/K/m.f.name;path.parent.mkdir(parents=True,exist_ok=True)
    write(m.root,m.version,path)
    stats={'before':digest(m.f),'after':digest(path),'changed_vertices':int(np.sum(abs(p-m.p).max(1)>.00001)),
        'uv_moved_corners':int(np.sum(abs(q-m.q).max(2)>1.e-8)),'uv_max':round(float(np.max(abs(q-m.q))),9),'panels':idx}
    return q,stats
def move(d,out):
    q=None;s=[]
    for l in range(3):
        m=raw(d,l,'_Win');q0,info=adjust(m,out,q)
        if q is not None:assert np.array_equal(q0,q)
        q=q0;s.append(info)
    savej(out/'records'/K/'corner.json',s)
if __name__=='__main__':move(*map(P,sys.argv[1:3]))
