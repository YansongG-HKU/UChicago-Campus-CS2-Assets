"""Match actual near and mid roof outlines and exterior fascia to the distant courtyards."""
from court_roof import *
from mesh_choice import mesh
from window_match import data
import court_roof
def pick(m):
    T=m.tri;roof=(m.n[:,2]>.49)&(m.n[:,2]<.62)&(T[:,:,2].max(1)>20.)
    idx=np.flatnonzero(roof);runs=[]
    for g in components(m.p,m.t[idx],.0003):
        f=idx[g];q=T[f];lo=q.min((0,1));hi=q.max((0,1))
        if max((hi-lo)[:2])<17.:continue
        axis=int((hi-lo)[:2].argmax())
        apex=np.unique(q[q[:,:,2]>20.,1-axis].round(3))
        assert len(apex)==1
        runs.append((lo.round(4),hi.round(4),axis,float(apex.item())))
    return sorted(runs,key=lambda r:tuple(r[0]))
def revise(root,src,out,trim=1):
    row=j(root/'index.json')[K]
    near,mid,old=[data(root/'cache',K,row['base'],l)[0]for l in range(3)]
    specs=pick(mid)
    # Near detail topology can split the strip. Check every endpoint directly.
    from scipy.spatial import cKDTree
    check=cKDTree(near.p)
    v,t=mesh(src/(K+'.npz'))
    m=Mesh(v,t);T=m.tri
    ids=np.flatnonzero((T[:,:,2].max(1)>20)&(m.n[:,2]>.49)&(m.n[:,2]<.62)&(m.area>70.))
    assert len(ids)==24,(len(ids),m.area[ids])
    planes=[];reports=[]
    for L,H,axis,midpoint in specs:
        ortho=1-axis
        lo,hi=L[axis],H[axis]
        z0,z1=L[2],H[2]
        # Endpoints are from FBX, never extrapolate the roof angle.
        tops=0;returns=0
        for side,x in [(-1,L[ortho]),(1,H[ortho])]:
            def pt(a,x,z):
                return [a,x,z] if not axis else [x,a,z]
            q=np.array([pt(lo,x,z0),pt(hi,x,z0),pt(hi,midpoint,z1),pt(lo,midpoint,z1)])
            delta=check.query(q)[0]
            assert max(delta)<.001,delta
            faces=upward(q[[[0,1,3],[1,2,3]]])
            planes.extend(faces);tops+=2
            # Read the full height of the measured vertical lip in this plane.
            match=(np.max(abs(mid.tri[:,:,ortho]-x),axis=1)<.0002)&(mid.n[:,ortho]*side>.999)
            match&=(abs(mid.tri[:,:,2].max(1)-z0)<.0002)&(np.ptp(mid.tri[:,:,axis],1)>3.)
            if not match.any() or not trim:continue
            bottom=mid.tri[match,:,2].min()
            rim=np.array([pt(lo,x,z0),pt(hi,x,z0),pt(hi,x,bottom),pt(lo,x,bottom)])
            d=check.query(rim)[0]
            assert max(d)<.001,d
            faces=rim[[[0,1,2],[0,2,3]]]
            if normal(faces)[0,ortho]*side<0:faces=faces[:,::-1]
            planes.extend(faces);returns+=2
        reports.append(dict(low=L.tolist(),high=H.tolist(),axis=axis,ridge=midpoint,slopes=tops,fascia=returns))
    assert len(specs)==6
    keep=np.setdiff1d(np.arange(len(t)),ids)
    p,t=tris([T[keep],np.array(planes)])
    print('after',len(t),topology(p,t))
    write_geo((p,t),out/(K+'.npz'))
    q=j(src/(K+'.json'));q.update(measured_roof=reports,output_faces=len(t))
    save(out/(K+'.json'),q)
if __name__=='__main__':revise(*map(Path,sys.argv[1:4]),*map(int,sys.argv[4:]))
