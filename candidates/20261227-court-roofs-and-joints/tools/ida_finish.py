"""Check both authored stringcourses, remove just the two daylight spans, register dormers and four stacks."""
from ida_join import *
from ida_bake import transfer4
from mesh_choice import mesh
from replace_mesh import rewrite
from rays import points
from trim import check_points
def bands(root,level,out):
    row=j(root/'index.json')[K]
    name=row['base']+(''if not level else '_LOD1')+'.fbx'
    path=root/'cache'/K/(name+'.npz')
    src=root/'staged'/K/name
    original=Mesh.read(path);p,t=original.p,original.t
    g={min(group):group for group in components(p,t,.0001)}
    report=[];omit=[]
    for i in (762,780):
        lo,hi=g[i+56],g[i]
        high=original.tri[hi];low=original.tri[lo]
        delta=high-[0.,0.,1.4]-low
        assert np.max(abs(delta))<.0002
        assert len(hi)==36
        x=np.linspace(-36.4,-11.3,251)
        y=np.linspace(high[:,:,1].min()+.002,high[:,:,1].max()-.002,9)
        X,Y=np.meshgrid(x,y);origin=np.c_[X.ravel(),Y.ravel(),np.full(X.size,7.4)]
        idx,h,_=original.cast(origin,np.broadcast_to([0.,0.,-1.],origin.shape))
        assert (idx>=0).all() and h.min()>.6
        report.append(dict(old_level_m=[7.41,7.59],kept_course_m=[6.01,6.19],source_triangles=hi.tolist(),
            strip_y_m=[float(y[0]),float(y[-1])],x_m=[float(x[0]),float(x[-1])],
            samples=len(origin),min_clear_air_gap_m=float(h.min()+.01),max_clear_air_gap_m=float(h.max()+.01),matched_lower_delta_max_m=float(abs(delta).max())))
        omit.append(hi)
    keep=np.ones(len(t),bool);keep[np.concatenate(omit)]=False
    a,b=subset(p,t,keep)
    rec=rewrite(src,path,out/'edits'/K/name,a,b,original.uv[keep],np.load(path)['n'][keep])
    save(out/'records'/K/(name+'.json'),dict(spans=report,model=rec,retain='All intersecting end/gable courses, windows and lower horizontal courses retained.'))
    print(name,len(b),[r['min_clear_air_gap_m']for r in report])
def revise(root,src,out,extra=0):
    p,t=mesh(src/(K+'.npz'));cfg=j(src/(K+'.json'));j0=np.cumsum([0]+list(cfg['kept'].values()));names=list(cfg['kept'])
    blocks={k:p[t[j0[i]:j0[i+1]]]for i,k in enumerate(names)}
    ref=[data(root/'cache',K,j(root/'index.json')[K]['base'],l)for l in range(3)]
    # Close the return to the actual measured plane of each light in near and mid.
    dormer=blocks['dormer']
    for _,wnd in ref[:2]:
        y=wnd.tri[:,:,1].mean(1);assert sum(abs(y+25.555)<.0002)>=12 and sum(abs(y+10.245)<.0002)>=6
    for y,front in [(-25.475,-25.555),(-10.325,-10.245),(-10.5,-10.245)]:
        dormer[abs(dormer[:,:,1]-y)<.0002,1]=front
    blocks.pop('window_returns')
    # The two end stacks and both small ones are visible from above.
    stacks=blocks['stacks']
    third=stacks[(stacks[:,:,0].min(1)>-14)&(stacks[:,:,0].max(1)<-10)]
    assert len(third)==10
    for m,_ in ref[:2]:
        nm=cKDTree(m.p)
        assert nm.query((third+[28.,0.,0.]).reshape(-1,3))[0].max()<.0002
    stacks=np.concatenate([stacks,third+[28.,0.,0.]])
    stacks[abs(stacks[:,:,2]-23.6)<.0002,2]=23.73
    blocks['stacks']=stacks
    # Close sides underneath the central gable. Stop at intersection with
    # the main pitched roof so no new exposed building height is introduced.
    ends=[]
    for side,x,b in [(-1,-5.,-5.7),(1,3.8,4.5)]:
        end=-25.5+7.55*(17.2-13.6)/(21.8-13.6)
        ends.extend(tri4([x,-27.01,15.4],[x,-27.01,17.2],[x,end,17.2],[x,-25.5,13.6],[side,0,0]))
        ends.extend(tri4([b,-27.01,15.4],[b,-27.01,17.2],[b,-26.65,17.2],[b,-26.65,15.4],[side,0,0]))
        ends.extend(tri4([x,-27.01,17.2],[b,-27.01,17.2],[b,-26.65,17.2],[x,-26.65,17.2],[0,0,1]))
    # At the rear ridge the entrance rises 1.2 m above the main roof.
    # Close that exposed triangle right down into the measured intersection.
    ends.append(np.array([[-.6,-17.95,23.],[3.8,-17.95,17.2],[-5.,-17.95,17.2]]))
    assert normal(np.array(ends[-1:]))[0,1]>.999
    blocks['entry']=np.concatenate([blocks['entry'],ends])
    if extra:blocks['entry']=blocks['entry'][:-extra]
    # The two cloister soffits are coplanar and overlap by 1.11 m².
    # Dissolve exactly their common plane. No raised trim or pitched roof
    # belongs to this union.
    roof=blocks['roofs']
    flat=(abs(roof[:,:,2]-4.65).max(1)<.0002)&(normal(roof)[:,2]<-.999)
    assert flat.sum()==4
    blocks['roofs']=np.concatenate([roof[~flat],plane_sets(roof[flat])])
    v,t=tris(list(blocks.values()))
    cfg.update(kept={k:len(a)for k,a in blocks.items()},chimney_heights_m=[24.43,24.43,23.73,23.73])
    assert len(t)==sum(cfg['kept'].values())
    print(len(t),topology(v,t),support(ref[-1][1],Mesh(v,t)))
    write_geo((v,t),out/(K+'.npz'));save(out/(K+'.json'),cfg)
if __name__=='__main__':
    root,src,out,fbx=map(Path,sys.argv[1:5])
    revise(root,src,out,*map(int,sys.argv[5:]))
    for l in (0,1):bands(root,l,fbx)
    transfer4(root,out,fbx)
