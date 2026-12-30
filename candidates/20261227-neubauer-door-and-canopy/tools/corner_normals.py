"""Restore split normals on confirmed back-lit triangles, without reversing the winding."""
from pathlib import Path
import sys,json
import numpy as np
from fbx_helpers import *
from surface import normal,flat,tangent_basis,indexed
from chart import tangent_data

def repair(src,out,low=False):
    root,ver=parse_fbx.parse(str(src))
    g=node(root,'Objects/Geometry')
    xyz=corners(g).astype('f8')
    q=map_uv(g)
    n=normals(g).astype('f8')
    dot=(normal(xyz)[:,None]*n).sum(-1)
    bad=dot.min(1)<-.001
    mask=bad.copy()
    if low:
        # In this exporter local axes already coincide with the metre datum.
        # Preserve smooth dome above the drum. Split corners on the planar lower structure.
        mask|=xyz[:,:,2].max(1)<32.901
    if not mask.any():raise ValueError(('Nothing to fix',src))
    n[mask]=flat(xyz[mask])
    if low:
        # Ten six-sided columns. Use cylindrical normals only on their vertical sides.
        p=xyz.mean(axis=1)
        z=xyz[:,:,2]
        cols=(abs(z.min(1)-6.06)<.001)&(abs(z.max(1)-16.8)<.001)&(p[:,1]<-18.)
        assert cols.sum()==120,cols.sum()
        for i in np.flatnonzero(cols):
            x=3.5*round((p[i,0]-1.75)/3.5)+1.75
            vec=xyz[i]-np.array([x,-19.45,0])
            vec[:,2]=0
            assert ((np.linalg.norm(vec,axis=1)>.539)&(np.linalg.norm(vec,axis=1)<.601)).all()
            n[i]=norm(vec)
    indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',n)
    frames=tangent_data(g)
    if frames:
        for (key,data),new in zip(frames,tangent_basis(xyz[mask],q[mask],n[mask])):
            data[mask]=new
            replace(g,key,data)
    assert (np.sum(normal(xyz)[:,None]*normals(g),axis=2)>=-.001).all()
    out.parent.mkdir(parents=True,exist_ok=True)
    write(root,ver,out)
    return dict(source_sha=digest(src),after_sha=digest(out),faces=int(mask.sum()),
                negative_faces_before=int(bad.sum()),negative_corners_before=int((dot<-.001).sum()),
                delta_bytes=out.stat().st_size-src.stat().st_size)

def main(src,report,patches,evidence):
    rows=json.loads(report.read_text());records={}
    for k,r in rows.items():
        if not r['reversed_faces'] or 'LowMemorialLibrary/' in k:continue
        records[k]=repair(src/k,patches/k)
        print(k,records[k]['faces'],flush=True)
    evidence.write_text(json.dumps(records,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
