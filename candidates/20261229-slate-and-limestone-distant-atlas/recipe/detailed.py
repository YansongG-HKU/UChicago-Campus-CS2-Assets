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
def one(root,k,tiers=range(3)):
    layers=[];out={};wins=[]
    for l in tiers:
        b=readmesh(root,k,l);m=asset(root,k,l)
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
