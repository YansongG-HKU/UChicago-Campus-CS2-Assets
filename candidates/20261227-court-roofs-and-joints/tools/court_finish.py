"""Close gable ends on the surveyed roof envelope and keep both tower coping lines."""
from court_portals import *
from scipy.spatial import cKDTree
from open_probe import probe
def run4(root,src,out,approach=0):
    row=j(root/'index.json')[K]
    ref=[data(root/'cache',K,row['base'],l)[0]for l in range(2)]
    mid=ref[1]
    p,t=mesh(src/(K+'.npz'));faces=p[t].copy()
    main=(np.ptp(faces[:,:,2],1)>5.)&(np.ptp(faces[:,:,:2],1).max(1)>8.)&(faces[:,:,2].max(1)>20)&(faces[:,:,2].max(1)<23.6)&(abs(normal(faces)[:,2])<.001)
    ids=np.flatnonzero(main);assert len(ids)==12
    end=(np.ptp(mid.tri[:,:,2],1)>5.)&(np.ptp(mid.tri[:,:,:2],1).max(1)>8.)&(mid.tri[:,:,2].max(1)>20)&(mid.tri[:,:,2].max(1)<23.6)&(abs(mid.n[:,2])<.001)
    ref_g=mid.tri[end]
    use=cKDTree(ref_g.mean(1)).query(faces[ids].mean(1))[1]
    assert len(np.unique(use))==12
    new=ref_g[use].copy()
    test=cKDTree(ref[0].p)
    assert np.max(test.query(new)[0])<.0003
    # The original 22 cm lip is included in the plane of each closed gable.
    new[:,:,2]+=.22
    # Fold back the 250 mm end overhang onto the gable plane on the
    # long north run. West crest glazing is at -48.105, not at the fascia.
    for q in new:
        dim=np.argmax(abs(normal(q[None])[0]))
        z=q[:,2].max()
        key=(abs(faces[:,:,2].max(1)-z)<.001)&(normal(faces)[:,2]>.45)&(np.ptp(faces[:,:,dim],1)>15.)
        choices=faces[key].reshape(-1,3)
        best=np.linalg.norm(q[:,None]-choices[None],axis=-1)
        shift=choices[best.argmin(1),dim]
        assert abs(shift-q[:,dim]).max()<.31
        if dim==0 and abs(q[:,0].mean())>48:
            # Keep the measured vertical bearing, with no open end.
            Q=(np.abs(faces[:,:,0]-shift[0])<.0002)&(faces[:,:,1]>=24.6998)&(faces[:,:,2]>15.07)&(faces[:,:,2]<23.46)
            Q&=(np.ptp(faces[:,:,0],1)>80.)[:,None]
            faces[Q,0]=q[0,0]
        else:
            q[:,dim]=shift
    faces[ids]=new
    # Both 9.6 m horizontal bands are in the original LOD0 and LOD1.
    up=(mid.n[:,2]>.9999)&(abs(mid.tri[:,:,2].max(1)-28.325)<.0003)&(mid.tri[:,:,0].min(1)<-29.8)
    bands=plane_sets(mid.tri[up])
    assert len(bands)==4 and np.max(test.query(bands)[0])<.0003
    # Discard only the end pier caps which are buried under the cloister roof.
    p0=faces.mean(1)
    covered=(abs(p0[:,2]-4.63)<.0002)&(normal(faces)[:,2]>.999)&(p0[:,1]>24.72)&(abs(p0[:,0]-6.3)<.5)
    assert covered.sum()==2
    parts=[faces[~covered],bands]
    v,t=tris(parts)
    z=j(src/(K+'.json'));z.update(coping=len(bands),ends=len(ids),covered_pier_caps=int(covered.sum()),output_faces=len(t))
    diag,counts=probe([(v,t)],432,els=(6,21,45),step=30);print(len(t),diag['summaries']['rear_face_first_m2'],topology(v,t),diag['hotspots'][:2])
    write_geo((v,t),out/(K+'.npz'));save(out/(K+'.json'),z)
if __name__=='__main__':run4(*map(Path,sys.argv[1:4]),*map(int,sys.argv[4:]))
