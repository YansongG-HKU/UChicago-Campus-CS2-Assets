"""Blender 4.3.2. Localize named PNG links only, then reopen each candidate in isolation."""
from pathlib import Path
import sys, json, shutil, traceback
import bpy, numpy as np
from io_scene_fbx import parse_fbx, encode_bin
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'20261120-three-campus/tools'))
from portable_readback import sha, visit, typed_tree_hash, encode_node

def checked_file(p, aliases,paths_only=False):
    root, version = parse_fbx.parse(str(p))
    changed = traversals = 0
    unit = None
    linked = set()
    for node in visit(root):
        if node.id == b'P' and node.props[0] == b'UnitScaleFactor':
            unit = node.props[-1]
        for i, v in enumerate(node.props):
            if not isinstance(v,bytes) or not v.lower().endswith(b'.png'):
                continue
            name = v.decode().replace(chr(92),'/').split('/')[-1]
            target = aliases.get(name,name)
            if not (p.parent/target).is_file() and len(name)==68 and name.endswith('.png'):
                h = name[:-4]
                # Cobb Gate normal was losslessly IDAT-recompressed. verify_cobb.py checks both.
                if p.parent.name=='CobbGate' and h=='5fd2b165b4a01ebabedcf700a78f9cb5e59f6637fef1b2b19e4d5e8a0f823bc2':
                    h='913ce9c4f906dee99fc395eacb4d2bb77f6bcfdf25803cef56d10e57783550ba'
                opts = [q.name for q in p.parent.glob('*.png') if sha(q)==h]
                if len(opts)==1:
                    target=opts[0]
            if not (p.parent/target).is_file() or Path(target).name!=target:
                raise ValueError((p.name,v,target))
            linked.add(target)
            if target.encode()!=v:
                if node.id.lower() not in (b'filename',b'relativefilename',b'p'):
                    raise ValueError((p.name,node.id,v))
                node.props[i]=target.encode()
                changed += 1
                traversals += int(b'../' in v.replace(b'\\',b'/'))
    if changed:
        expected = typed_tree_hash(root)
        with encode_bin.FBXElem.enable_multithreading_cm():
            out = encode_node(root)
        encode_bin.write(str(p),out,version)
        tree, v = parse_fbx.parse(str(p))
        if v!=version or typed_tree_hash(tree)!=expected:
            raise ValueError('FBX tree mismatch '+p.name)
    if paths_only:
        return dict(sha256=sha(p),edits=changed,escapes=traversals)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if 'FINISHED' not in bpy.ops.import_scene.fbx(filepath=str(p),use_image_search=False):
        raise ValueError('FBX import failed')
    images = set()
    for im in bpy.data.images:
        if im.source!='FILE':
            continue
        f = Path(bpy.path.abspath(im.filepath)).resolve()
        if f.parent!=p.parent or not f.is_file():
            raise ValueError((im.name,f))
        im.reload()
        if min(im.size)<1:
            raise ValueError(im.name)
        images.add(f.name)
    if linked != images:
        raise ValueError(('FBX/image list mismatch',linked-images,images-linked))
    metrics = dict(tri=0,zero=0,collapsed_uv=0,missing_uv=0,outside_uv=0)
    bounds=[]
    for obj in bpy.context.scene.objects:
        if obj.type!='MESH':
            continue
        m=obj.data
        m.calc_loop_triangles()
        n=len(m.loop_triangles)
        if not n:
            continue
        mat=np.array(obj.matrix_world)
        pts=np.empty(len(m.vertices)*3,'f4')
        m.vertices.foreach_get('co',pts)
        pts=pts.reshape(-1,3) @ mat[:3,:3].T + mat[:3,3]
        if not np.isfinite(pts).all():
            raise ValueError('non-finite vertex')
        bounds.extend((pts.min(0),pts.max(0)))
        metrics['tri']+=n
        area=np.empty(n,'f4')
        m.loop_triangles.foreach_get('area',area)
        metrics['zero']+=int((area<=1e-10).sum())
        if not m.uv_layers.active:
            metrics['missing_uv']+=n
            continue
        uv=np.empty(2*len(m.loops),'f4')
        m.uv_layers.active.uv.foreach_get('vector',uv)
        if not np.isfinite(uv).all():
            raise ValueError('nonfinite uv')
        metrics['outside_uv']+=int(((uv<-.00001)|(uv>1.00001)).sum())
        ids=np.empty(3*n,'i4')
        m.loop_triangles.foreach_get('loops',ids)
        q=uv.reshape(-1,2)[ids].reshape(n,3,2).astype('f8')
        u,v=q[:,1]-q[:,0],q[:,2]-q[:,0]
        metrics['collapsed_uv']+=int((np.abs(u[:,0]*v[:,1]-u[:,1]*v[:,0])<=1e-14).sum())
    if not bounds:
        raise ValueError('empty mesh')
    return dict(sha256=sha(p),version=version,unit=unit,edits=changed,escapes=traversals,
                images=len(images),min_m=np.min(bounds,0).round(6).tolist(),
                max_m=np.max(bounds,0).round(6).tolist(),**metrics)

def main(src,out,school,paths_only):
    if (src/'inventory.json').exists():
        meta=json.loads((src/'inventory.json').read_text())[school]
    else:
        index=json.loads((Path(__file__).resolve().parents[1]/'patches/index.json').read_text())
        meta={k.split('/')[1]:{'files':v['final']} for k,v in index.items() if k.startswith(school+'/')}
    log=out/'records'/school
    log.mkdir(parents=True,exist_ok=True)
    failed=[]
    for name,r in sorted(meta.items()):
        d=out/school/name
        if (log/(name+'.json')).exists():
            raise FileExistsError(log/(name+'.json'))
        shutil.copytree(src/school/name,d)
        aliases=json.loads((d/'settings.json').read_text())['sharedAssets']
        results={}
        for p in sorted(d.glob('*.fbx')):
            if r['files'][p.name]!=sha(p):
                raise ValueError('FBX input mismatch')
            try:
                results[p.name]=checked_file(p,aliases,paths_only)
            except Exception as exc:
                results[p.name]={'error':str(exc)}
                traceback.print_exc()
                failed.append(p.name)
        (log/(name+'.json')).write_text(json.dumps(results,indent=1))
        print('REOPEN',school,name,len(results),sum('error' in a for a in results.values()),flush=True)

    if failed:
        raise ValueError(failed)

if __name__=='__main__':
    a,b,s,*extra=sys.argv[sys.argv.index('--')+1:]
    main(Path(a).resolve(),Path(b).resolve(),s,extra==['--paths-only'])
