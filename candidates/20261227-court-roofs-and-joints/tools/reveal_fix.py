"""Reverse only inconsistent reveals with co-located four-point proof from LOD0. Leave UVs in their original positions."""
from winding_audit import *
from replace_mesh import rewrite
def reverse(near,m,shade,count):
    bad,ok=incidence(m.p,m.t)
    ids=np.unique(bad)
    rev,aligned=orientation(m,near,ids)
    select=ids[(rev==4)&(aligned==0)]
    assert len(select)==count and len(bad)==count
    target=m.t.copy();uv=m.uv.copy();norm=shade.copy()
    target[select]=target[select,::-1]
    uv[select]=uv[select,::-1]
    norm[select]=-norm[select,::-1]
    assert len(incidence(m.p,target)[0])==0
    lifted=Mesh(m.p,target,uv)
    flips,matches=orientation(lifted,near,select)
    assert np.all(matches==4)
    return lifted,norm,dict(reversed_triangles=int(len(select)),reveals=int(len(select)//8),
        area_m2=round(float(m.area[select].sum()),5),matched_near_after=int(matches.sum()),
        wrong_edge_pairs=[len(bad),0],face_indices=select.tolist())
def kelly(src,out):
    k='Chicago/KellyHall';base='KellyHall'
    f=base+'_LOD1.fbx';folder=src/'cache'/k;path=folder/(f+'.npz')
    original=Mesh.read(path);a=Mesh.read(folder/(base+'.fbx.npz'))
    m,n,rec=reverse(a,original,np.load(path)['n'],752)
    rec.update(rewrite=rewrite(src/'staged'/k/f,path,out/'edits'/k/f,m.p,m.t,m.uv,n))
    save(out/'records'/(k+'-reveal.json'),rec)
if __name__=='__main__':kelly(*map(Path,sys.argv[1:]))
