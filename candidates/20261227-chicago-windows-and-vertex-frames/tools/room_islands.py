"""Move corresponding UV islands together across LODs whenever possible.
This routine does not transform any model-space vertices or normals."""
from uv_stitch import *
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from glass_metrics import measure
from rays import Mesh
from room_drift import projected
from anchor_faces import fbx
def components_uv(q,eps=.031/4096):
    cart=sh.polygons(q)
    s=sh.STRtree(cart)
    i,j=s.query(cart,predicate='dwithin',distance=eps)
    return connected_components(coo_matrix((np.ones(len(i),'i4'),(i,j)),shape=(len(q),len(q))),directed=False)[1]
def duplicates(q):
    # The same triangle index appears once per level. Do not mix
    # additional faces into the normalization check.
    h=q.astype('f2').astype('f8')
    i,j=sh.STRtree(sh.polygons(h)).query(sh.polygons(h))
    v=i<j
    i,j=i[v],j[v]
    bad=sh.area(sh.intersection(sh.polygons(h[i]),sh.polygons(h[j])))>1.e-9
    return np.r_[i[bad],j[bad]]
def problems(Q):
    out=[]
    for q in Q:
        h=q.astype('f2').astype('f8')
        test=area2(h)*np.sign(area2(q))<2.01e-9
        test[duplicates(q)]=True
        out.append(test)
    return np.concatenate(out)
def report(root,k,role='Win'):
    Q=[fbx(root,k,l,'_'+role)[1].uv for l in range(3)]
    q=np.concatenate(Q)
    c=components_uv(q);bad=problems(Q)
    print(k,role,len(np.unique(c)),'affected',len(np.unique(c[bad])),'n',int(bad.sum()),flush=True)
    notes=[]
    for i in np.unique(c[bad]):
        a=q[c==i]
        notes.append((len(a),bad[c==i].sum(),*np.ptp(a,axis=(0,1))*4096))
    if notes:
        print(np.asarray(sorted(notes,reverse=True)[:4]).round(1).tolist(),flush=True)
if __name__=='__main__':
    for k in sys.argv[1:]:report(Path('after25'),k)
