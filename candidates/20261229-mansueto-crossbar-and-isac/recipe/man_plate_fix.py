"""Eliminate four near-collinear faces by subdividing each long edge at its two actual intermediate points."""
from geo import *
from precision import overlap
from guard8 import unsafe
from scipy.spatial import cKDTree
from surface import tangent_basis
K='Chicago/MansuetoLibrary'
def build(d,out):
    a=asset(d,K,0)
    m=readmesh(d,K,0);G=group(m);indices=m.groups[35903]
    old=a.tri[indices].reshape(-1,3)
    _,i=np.unique(old.round(6),axis=0,return_index=True)
    verts=old[i];assert len(indices)==28 and len(verts)==16
    assert np.array_equal(np.where(m.area<1.e-6)[0],[35905,35907,75281,75283])
    remove=[];t=[];q=[];r=[]
    for parent,sliver,row,tip,flip in [(35904,[35905,35907],[3,5,7,15],13,False),
                                     (75280,[75281,75283],[2,4,6,14],12,True)]:
        ids=np.array([[x,y,tip]for x,y in zip(row,row[1:])])
        if flip:ids=ids[:,[0,2,1]]
        assert abs(verts[[row[0],row[-1],tip]if not flip else [row[0],tip,row[-1]]]-a.tri[parent]).max()<1.e-8
        p=verts[row];e=p[-1]-p[0]
        f=((p-p[0])@e)/(e@e)
        d2=np.linalg.norm(p-p[0]-e*f[:,None],axis=1)
        assert d2.max()<.000003 and (np.diff(f)>.15).all()
        uv=a.q[parent];u=np.zeros((16,2))
        u[row]=uv[0]+f[:,None]*(uv[2 if flip else 1]-uv[0]);u[tip]=uv[1 if flip else 2]
        T=verts[ids];Q=u[ids]
        assert (normal(T)@normal(a.tri[[parent]])[0]>.999999).all()
        assert not unsafe(Q).any()
        r.append(dict(face=parent,collinear_faces=sliver,split_parameters=f.round(9).tolist(),residual_um=(d2*1.e6).round(5).tolist()))
        remove.extend([parent]+sliver);t.extend(T);q.extend(Q)
    keep=indices[~np.isin(indices,remove)]
    s=np.vstack([a.tri[keep],t]);v=s.reshape(-1,3)
    ids=np.asarray([min(u) for u in cKDTree(v).query_ball_point(v,.000001)]).reshape(-1,3)
    pairs=Counter(zip(ids.ravel(),np.roll(ids,1,axis=1).ravel()))
    assert len(pairs)==84 and all(c==1 and pairs[j,i]==1 for (i,j),c in pairs.items())
    areas=np.linalg.norm(np.cross(s[:,1]-s[:,0],s[:,2]-s[:,0]),axis=1)*.5
    assert areas.min()>.001
    rec=a.write(out/'edits',remove,t,q,flat(np.array(t)),sections=[0]*3+[1]*3,eps=1.e-8)
    savej(out/'records'/K/'crossbar.json',dict(cuts=r,smallest_local_m2=float(areas.min()),export=rec))
    print(K,rec['after'],r)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
