"""Apply a validated room plan to raw FBX. Keep material IDs and geometry.
Untouched polygons retain their original, unrounded UV values and vector frames.
"""
from surface import *
from guard8 import unsafe
from review import j,save
from layer_survey import fields
from anchor_faces import fbx
from room_drift import projected
import sys,traceback
def patch(f,m,proposed,dest,room):
    tree,rev=parse_fbx.parse(str(f));g=node(tree,'Objects/Geometry')
    q=map_uv(g);t=ids_array(g);n=normals(g)
    assert np.array_equal(t,m.t) and np.array_equal(q.astype('f4'),m.uv)
    assert proposed.shape==q.shape
    move=(proposed!=m.uv).any(axis=2)
    change=move.any(1)
    update=q.copy();update[move]=proposed[move]
    assert np.isfinite(update).all() and update.min()>=0 and update.max()<=1
    for prec in ('f4','f2'):
        value=update.astype(prec).astype('f8')
        assert (area2(value)*area2(q)>0).all()
        if room:assert np.array_equal(np.floor(m.uv*5),np.floor(value*5))
    result=fields(update.astype('f4').astype('f8'))
    assert not result['risky']
    assert not any(result[tag][s]for tag in ('actual','simulated')for s in ('small','intersections')),result
    report=dict(source=digest(f),changes=int(change.sum()),loops=int(move.sum()),
                max_displacement=float(np.max(abs(update-q))),before=fields(m.uv),after=result)
    if not change.any():
        report['new']=report['source'];return report
    indexed(g,'LayerElementUV/UV','LayerElementUV/UVIndex',update)
    assert np.array_equal(map_uv(g),update)
    tangent=tangent_data(g)
    if tangent:
        raw=field(g,'Vertices',3)[t]
        a,b=tangent_basis(raw[change],update[change],n[change])
        assert len(tangent)==2
        ns=norm(n[change])
        err=np.max(abs(np.stack([(ns*a).sum(-1),(a*b).sum(-1),(ns*b).sum(-1)])))
        assert err<1.e-6
        report.update(corrected_frames=int(change.sum())*3,max_orthogonality_error=float(err))
        for (name,orig),repl in zip(tangent,[a,b]):
            h=orig.copy()
            h[change]=repl
            replace(g,name,h)
    dest.mkdir(parents=True,exist_ok=True)
    out=dest/f.name
    assert not out.exists()
    write(tree,rev,out)
    r,v=parse_fbx.parse(str(out));test=node(r,'Objects/Geometry')
    assert np.array_equal(map_uv(test),update)
    assert np.array_equal(normals(test),n)
    assert np.array_equal(ids_array(test),m.t)
    assert np.array_equal(field(g,'Vertices',3),field(test,'Vertices',3))
    report['new']=digest(out)
    return report
def run(root,k,role,plan,dest):
    y=np.load(plan/'plans'/k/(role+'.npz'))
    res={};src=[];data=[]
    for l in range(3):
        f,m=fbx(root,k,l,'_'+role);q=y[f.name]
        src.append(m);data.append(q)
        res[f.name]=patch(f,m,q,dest/'edits'/k,role=='Win')
    assert set(res)==set(y.files)
    log=dict(role=role,source=str(plan.name),levels=res)
    if role=='Win':
        proj=projected(src,data)
        assert all(not v['lost_m2'] and not v['shift_100ppm_m2']for v in proj),proj
        log.update(projection=proj)
    save(dest/'records'/(k+'-'+role+'.json'),log)
    print('DONE',k,role,*[v['changes']for v in res.values()],flush=True)
if __name__=='__main__':
    root,dest,config=map(Path,sys.argv[1:4])
    errors=[]
    for k,roles in j(config).items():
        for role,plan in roles.items():
            try:run(root,k,role,Path(plan),dest)
            except Exception as exc:traceback.print_exc();errors.append((k,role,repr(exc)))
    if errors:raise RuntimeError(errors)
