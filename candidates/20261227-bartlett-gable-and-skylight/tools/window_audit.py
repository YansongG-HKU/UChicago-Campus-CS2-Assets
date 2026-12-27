"""Compare window sub-mesh topology, geometric correspondence and per-corner UV channels."""
from pathlib import Path
from fbx_helpers import *
import sys,json,re
from scipy.spatial import cKDTree
from collections import Counter
def sorted_rows(a):
    return a[np.lexsort(a.T[::-1])]
def as_rows(t):
    # Rotate/sort corners just for a geometric correspondence test. Does not alter FBX data.
    x=np.round(t.astype('f8'),6)
    i=np.lexsort(x.transpose(2,0,1)[::-1],axis=-1)
    return sorted_rows(x[np.arange(len(t))[:,None],i].reshape(len(t),-1))
def compare(a,b):
    t,q=a['p'][a['t']].astype('f8'),a['uv']
    u,v=b['p'][b['t']].astype('f8'),b['uv']
    d0,j0=cKDTree(u.reshape(-1,3)).query(t.reshape(-1,3))
    d1,j1=cKDTree(t.reshape(-1,3)).query(u.reshape(-1,3))
    result=dict(triangles=[len(q),len(v)],same_topology=np.array_equal(a['t'],b['t']),identical_triangle_uv=np.array_equal(q,v),
           same_uv_set=np.array_equal(as_rows(q),as_rows(v)),same_corner_uv=np.array_equal(sorted_rows(q.reshape(-1,2)),sorted_rows(v.reshape(-1,2))),
           unique_uv=[len(np.unique(x.reshape(-1,2),axis=0)) for x in (q,v)],
           corner_distance_m=[np.round(np.percentile(ds,[50,95,100]),6).tolist() for ds in (d0,d1)],
           corners_gt_2cm=[int((ds>.02).sum()) for ds in (d0,d1)])
    if t.shape==u.shape:
        result.update(max_ordered_point_distance_m=round(float(np.linalg.norm(t-u,axis=-1).max()),7),
            max_ordered_uv_change=round(float(abs(q-v).max()),8))
    return result
def main(src,cache,index,out):
    rows=json.loads(index.read_text());collect={}
    for k,row in rows.items():
        arr=[];bindings={}
        for level,s in enumerate(['','_LOD1','_LOD2']):
            f=row['base']+s+'_Win.fbx'
            arr.append(dict(np.load(cache/k/(f+'.npz'))) if f in row['final'] else None)
        pairs={str(i):compare(arr[0],arr[i]) for i in [1,2] if arr[0] is not None and arr[i] is not None}
        for n in row['final']:
            if not re.search('_(Win|Gra|Gls|Wat)\\.fbx$',n):continue
            root,ver=parse_fbx.parse(str(src/k/n))
            obj=node(root,'Objects')
            mats=[r.props[0] for r in obj.elems if r.id==b'Material']
            layers=[x for g in obj.elems if g.id==b'Geometry' for x in g.elems if x.id==b'LayerElementMaterial']
            if mats or layers:bindings[n]=dict(materials=len(mats),layers=len(layers))
        note=dict(window_faces=[len(x['t']) if x else 0 for x in arr],bindings=bindings,pairs=pairs)
        collect[k]=note
        if bindings or any(not r['identical_triangle_uv'] or r.get('max_ordered_point_distance_m',1)>.01 for r in pairs.values()) or (arr[0] and len(pairs)<2):
            print(k,note['window_faces'],len(bindings),[(i,r['same_uv_set'],r['same_corner_uv'],r['corners_gt_2cm'],r.get('max_ordered_point_distance_m')) for i,r in pairs.items()],flush=True)
    out.write_text(json.dumps(collect,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
