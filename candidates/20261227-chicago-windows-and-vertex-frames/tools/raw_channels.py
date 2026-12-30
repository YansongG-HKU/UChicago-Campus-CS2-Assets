"""Read raw FBX vector fields. Keep zero vectors separate from imported values."""
from guard8 import *
def inspect_raw(f):
    tree,v=parse_fbx.parse(str(f))
    items=[]
    for g in node(tree,'Objects').elems:
        if g.id!=b'Geometry' or g.props[-1]!=b'Mesh':continue
        ix=np.array(val(g,'PolygonVertexIndex'))
        stop=np.flatnonzero(ix<0)
        lengths=np.diff(np.r_[-1,stop]);ix[stop]=~ix[stop]
        assert set(lengths).issubset({3,4})
        # Loop data is stored per polygon corner. Preserve all native quads.
        # The optional fan below is used solely to flag occupied UV charts.
        # Blender's own tessellation is checked separately by uv_survey.py.
        loops=np.concatenate([stop[:,None]+1-lengths[:,None]+np.arange(3),stop[lengths==4,None]+[-3,-1,0]])
        t=ix[loops];uq=map_uv(g).reshape(-1,2)
        q=uq[loops]
        u=unsafe(q)
        assert len(t)==len(u)
        r=dict(triangles=len(t),native_quads=int((lengths==4).sum()),half=int(u.sum()))
        pos=field(g,'Vertices',3)[t]
        lens=np.linalg.norm(np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0]),axis=-1)
        r.update(zero_area=int((lens<=1e-13).sum()))
        tv=tangent_data(g)
        for name,x in [('Normals',normals(g)),*[(a.split('/')[-1],b) for a,b in tv]]:
            assert np.isfinite(x).all() and x.size==len(ix)*3,(name,x.shape,len(t))
            d=np.linalg.norm(x.reshape(-1,3),axis=1)
            mask=d<1.e-8
            r[name]=[int(mask.sum()),int(mask[loops].any(1).sum()),int((mask[loops].any(1)&u).sum()),int((abs(d-1.)>.02).sum())]
        items.append(r)
    assert items
    return items
def check(root,dst,rx):
    import re,traceback
    rows={}
    for k,r in j(root/'index.json').items():
        if not re.search(rx,k):continue
        for name,h in r['final'].items():
            if not name.endswith('.fbx'):continue
            f=root/'staged'/k/name
            try:
                assert digest(f)==h,(h,digest(f))
                v=inspect_raw(f)
                rows[k+'/'+name]=v
                if any(n['zero_area']or any(n.get(t,[0])[0]for t in ['Normals','Tangents','Binormals'])for n in v):
                    print(k,name,v,flush=True)
            except Exception as e:
                print('FAILED',k,name,repr(e),flush=True)
                traceback.print_exc()
    print('total',len(rows),flush=True)
    save(dst,rows)
if __name__=='__main__':check(*map(Path,sys.argv[1:3]),sys.argv[3] if len(sys.argv)>3 else '.')
