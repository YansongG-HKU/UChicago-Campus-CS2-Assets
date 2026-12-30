"""The combined variant transfers the shared plane to the residence only at this exact placement."""
from pathlib import Path
from court import *
def verify(before,after,out):
    orig=j(before/'matrices.json');new=j(after/'matrices.json')
    assert orig['placement']==new['placement']
    p=np.asarray(orig['placement']['BakerDining'])[:3,3]
    data={};before_levels=[.05,.5,1.8,3.5,4.75,5.7,5.81,6.1,7.,8.]
    for l,s in enumerate(['','_LOD1','_LOD2']):
        b=assembly(before/('BakerDining'+s+'.npz'),p)
        t=assembly(after/('BakerDining'+s+'.npz'),p)
        r=assembly(after/('CampusNorthResidential'+s+'.npz'),p)
        assert orig['fbx']['CampusNorthResidential'+s+'.fbx']==new['fbx']['CampusNorthResidential'+s+'.fbx']
        base=overlap(b,r);trial=overlap(t,r)
        assert trial['opposed_m2']==trial['same_m2']==0
        assert trial['Residence'][1]['area_m2']>=125.3117
        take=np.ones(len(b.t),bool);take[base['Baker'][0]['face_ids']]=False
        assert np.array_equal(b.tri[take],t.tri)
        n=0;crossings=[]
        # A sloping return can intersect the section line without owning a patch of wall.
        # Keep such sections and report their normals; count only fragments parallel to the seam.
        seam_panels=np.flatnonzero(abs(t.n@N)>.9999)
        parallel=Mesh(t.p,t.t[seam_panels])
        parallel_hits=wall_hits(parallel)
        for i,(x,y) in enumerate(zip(trial['Baker_hits'],trial['Residence_hits'])):
            if i%10<6:
                assert all(abs(e)>.0001 for e in parallel_hits[i])
                if any(abs(e)<=.0001 for e in x):
                    z=before_levels[i%10]
                    center=START+(END-START)*(.1+(i//10)*.2)+np.array([0.,0.,z])
                    idx,dist,w=t.cast((center-N*.0005)[None],N[None])
                    assert idx[0]>=0 and abs(dist[0]-.0005)<.0001
                    dot=t.n[idx[0]]@N
                    assert abs(dot)<.95
                    crossings.append(dict(station=i,face=int(idx[0]),normal_dot=round(float(dot),6)))
                assert any(abs(e)<.0001 for e in y)
                n+=1
        print(l,n,base['opposed_m2'],trial['opposed_m2'],trial['Residence'][1]['area_m2'])
        data[l]=dict(nonparallel_intersections=crossings,contact_probes=n,after=trial,removed_triangles=int((~take).sum()),retained_surfaces_identical=True)
    save(out,dict(source=new,results=data))
if __name__=='__main__':verify(*map(Path,sys.argv[1:]))
