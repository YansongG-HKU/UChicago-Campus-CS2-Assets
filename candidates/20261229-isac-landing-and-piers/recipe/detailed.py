"""Targeted Blender readback diagnostics. Triangle plane overlaps are pairwise, not a surface union."""
from geo import *
from planeaudit import test
from vertex_move import pierce
import support_scan,window_match
from surface import topology
from types import SimpleNamespace
from score import screen,compare,read
def brief(z):
    v=np.array([a[0]for a in z['pairs']])
    return dict(pairwise_m2=z['pairwise_m2'],pairs=len(v),over_1e_minus_6=int((v>1e-6).sum()),over_1e_minus_5=int((v>1e-5).sum()),largest=z['pairs'][:8])
def source_geometry(root,k,l,mesh):
    """Validate Blender triangles against source polygon membership before reading native positions."""
    from surface import parse_fbx,node,field
    if k!='Penn/FranklinField' or l!=0:return asset(root,k,l)
    f=root/'staged'/k/(j(root/'index.json')[k]['base']+'.fbx')
    r,_=parse_fbx.parse(str(f));g=node(r,'Objects/Geometry')
    raw=field(g,'Vertices',3)
    z=field(g,'PolygonVertexIndex',1).ravel().copy()
    split=np.r_[-1,np.where(z<0)[0]]
    count=np.diff(split)-2
    assert (count==1).sum()==2244 and (count==2).sum()==7704 and count.sum()==len(mesh.t)
    z[z<0]=~z[z<0]
    seq=np.r_[0,np.cumsum(count)]
    for i in range(len(count)):
        p=list(map(int,z[split[i]+1:split[i+1]+1]))
        tri=mesh.t[seq[i]:seq[i+1]].tolist()
        assert set(sum(tri,[]))==set(p)
        def edge(x):return list(zip(x,x[1:]+x[:1]))
        directed=Counter(t for row in tri for t in edge(row))
        assert directed-Counter({(b,a):n for (a,b),n in directed.items()})==Counter(edge(p))
    axis=asset(root,k,1).R
    pt=raw@axis
    assert pt.shape==mesh.p.shape and np.max(abs(pt-mesh.p))<.00006
    return SimpleNamespace(tri=pt[mesh.t])
def one(root,k,tiers=range(3)):
    layers=[];out={};wins=[]
    for l in tiers:
        b=readmesh(root,k,l);m=source_geometry(root,k,l,b)
        t=test(b)
        exact=test(SimpleNamespace(tri=m.tri,n=normal(m.tri)))
        clusters=support_scan.clusters(b.tri)
        details=dict(triangles=len(b.t),lo=b.p.min(0).tolist(),hi=b.p.max(0).tolist(),
            topology=topology(b.p,b.t),support=clusters,blender={s:brief(t[s])for s in t},
            source={s:brief(exact[s])for s in exact})
        for tag in ('_Win','_Gls'):
            win=readmesh(root,k,l,tag)
            if win is None:continue
            details[tag]=dict(faces=len(win.t),crossings=pierce(b.tri,win),support=window_match.support(win,b))
            if tag=='_Win':wins.append([b,win])
        layers.append(details)
    out['lod']=layers
    if len(wins)==3:out['windows']=window_match.check(wins)
    return out
def run(root,after,k):
    name=k.split('/')[-1]+'.json';p=after/'detail'/name
    if p.is_file():return j(p)
    result=dict(before=one(root,k),after=one(after,k))
    savej(p,result)
    return result
def report(z):
    for tag,levels in z.items():
        print(tag,'clusters>1mm / same>1mm² FBX and Blender / window edge hits / support >1cm')
        for r in levels['lod']:
            w=r.get('_Win',{})
            print(r['triangles'],r['support'][0]['above'],r['source']['same']['over_1e_minus_6'],r['blender']['same']['over_1e_minus_6'],w.get('crossings',{}).get('coord_unique'),w.get('support',{}).get('behind_by_1cm_m2'))
        if 'windows'in levels:print('visibility',levels['windows']['visible'])
def project_image(folder,views):
    result={}
    for v in views:
        src=folder/v
        files={'old1':'old1','old2':'old2','trial1':'trial1' if(src/'trial1.png').is_file()else 'old1','trial2':'trial2'}
        if not all((src/(tag+'.png')).is_file() for tag in files.values()):continue
        raw=[read(src/(tag+'.png'))for tag in files.values()]
        result[v]={}
        for w in [96,160,240,384]:
            b,x,c,y=[screen(a,w)for a in raw]
            result[v][str(w)]=dict(before=compare(b,x),after=compare(c,y),fixed_mid_reference=compare(b,y))
    return result
if __name__=='__main__':
 before,after=map(P,sys.argv[1:3])
 for k in sorted(j(after/'subset.json')):
    print(k,flush=True);report(run(before,after,k))
