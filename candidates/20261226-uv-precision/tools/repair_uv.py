"""Build six body and six textured-glass repairs directly from verified standalone inputs."""
from pathlib import Path
import sys,re,json,io
import numpy as np
from PIL import Image
from chart import area2,make_chart,assign
from fbx_helpers import *
from palette import save_png,sample,encode,rebake
from uv_study import KEYS,ROLES,footprint
from glass_metrics import measure

TARGETS=KEYS+['Columbia/KentHall','Columbia/PhilosophyHall']

def select(src,base,has_body):
    meshes={};aligned=[]
    for lod in ('','_LOD1'):
        for suffix in ('','_Gls'):
            f=src/(base+lod+suffix+'.fbx')
            if not f.is_file():continue
            root,v=parse_fbx.parse(str(f))
            g=node(root,'Objects/Geometry')
            text=any(r.id==b'Texture' for r in node(root,'Objects').elems)
            if suffix and not text:continue
            q=map_uv(g)
            read=q.astype('f4').astype('f8')
            assert q.min()>0 and q.max()<1
            aligned.extend([q,read])
            if suffix:
                mask=np.ones(len(q),bool)
            elif has_body:
                mask=abs(area2(read))<1e-12
                assert mask.any()
            else:continue
            assert not np.any((abs(area2(q))<1e-12)&~mask)
            point=(read[mask]==read[mask,:1]).all((1,2)) if not suffix else np.zeros(mask.sum(),bool)
            meshes[f.name]=[root,v,mask,read[mask],point,make_chart(g,mask)]
    return meshes,np.vstack(aligned)

def reserve(used,target):
    for dim,margin in ((64,64),(64,48),(64,32),(32,64),(32,48)):
        avail=~footprint(used,4096,dim,margin)
        avail[[0,-1],:]=False
        avail[:,[0,-1]]=False
        if avail.sum()>=target:
            # Morton ordering places similar sorted samples near each other.
            y,x=np.where(avail)
            order=np.zeros(len(x),np.int64)
            for i in range(8):
                order+=((x>>i)&1)<<(2*i)
                order+=((y>>i)&1)<<(2*i+1)
            idx=np.argsort(order)[:target]
            return dim,margin,np.stack([x[idx],y[idx]],1)*dim
    raise ValueError('No safe palette space')

def build(src,dest,base,body):
    dest.mkdir(parents=True,exist_ok=True)
    meshes,used=select(src,base,body)
    allpoints=np.concatenate([q[is_point,0] for _,_,mask,q,is_point,_ in meshes.values()])
    pts,pidx=np.unique(allpoints,axis=0,return_inverse=True)
    pidx=pidx.ravel()
    colors=[];widths=[]
    paths={r:src/(base+'_'+r+'.png') for r in ROLES}
    for role,path in paths.items():
        im=np.asarray(Image.open(path))
        assert im.shape[:2]==(4096,4096)
        colors.append(encode(sample(im,pts,role)))
        widths.append(im.shape[2])
    del im
    combined,table=np.unique(np.column_stack(colors),axis=0,return_inverse=True)
    table=table.ravel()[pidx]
    constant=np.split(combined,np.cumsum(widths)[:-1],axis=1)
    start=0;custom=[];slots={};addresses={}
    for filename,(_,_,mask,q,points,chart) in meshes.items():
        ids=np.empty(len(q),int)
        ids[points]=table[start:start+points.sum()]
        start+=points.sum()
        for i in np.flatnonzero(~points):
            key=('glass' if '_Gls' in filename else 'body',int(i),q[i].tobytes(),chart[i].tobytes())
            if key not in slots:
                slots[key]=len(combined)+len(custom)
                custom.append((chart[i],q[i]))
            ids[i]=slots[key]
        addresses[filename]=ids
    assert start==len(table)
    dim,margin,corner=reserve(used,len(combined)+len(custom))
    centers=corner+dim//2
    xy=corner.copy()
    xy[:,1]=4096-corner[:,1]-dim
    report=dict(slot_px=dim,exclusion_px=margin,point_tris=len(allpoints),source_points=len(pts),
                palette_slots=len(combined),gradient_slots=len(custom),files={},textures={})
    for filename,(root,v,mask,q,points,chart) in meshes.items():
        g=node(root,'Objects/Geometry')
        ids=addresses[filename]
        uv=(centers[ids,None]+chart*(dim//4))/4096
        info=assign(g,mask,uv)
        info.update(edited=int(mask.sum()),before_zero=int((abs(area2(q))<=1e-14).sum()))
        if '_Gls' in filename:
            info['glass']=m=measure(uv)
            assert m['small']==m['intersections']==0
        write(root,v,dest/filename)
        report['files'][filename]=info
    del meshes
    for role,path,col in zip(ROLES,paths.values(),constant):
        data=path.read_bytes()
        im=np.asarray(Image.open(io.BytesIO(data)))
        tiles=list(col)+[rebake(im,role,t,q,dim) for t,q in custom]
        del im
        new,n=save_png(data,tiles,xy,dim)
        if n:(dest/path.name).write_bytes(new)
        report['textures'][role]=dict(changed_pixels=n,delta_bytes=len(new)-len(data))
        print(src.name,role,n,len(new)-len(data),flush=True)
    return report

def main(src,out,index,report,regex):
    d=json.loads(index.read_text())
    for k in TARGETS:
        if not re.search(regex,k):continue
        assert {p.name:digest(p) for p in (src/k).iterdir() if p.is_file()}==d[k]['final']
        print('START',k,flush=True)
        result=build(src/k,out/k,d[k]['base'],k in KEYS)
        dest=report/(k+'.json')
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(json.dumps(result,indent=1)+'\n')
        print('DONE',k,result['slot_px'],result['point_tris'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:5]),sys.argv[5])
