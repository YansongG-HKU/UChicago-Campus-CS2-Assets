"""Resolve roof level joints against the actual survey lines and cover the raised curtain returns."""
from reg_fit import *
from reg_plan import uv,skin
def shoulder(t,i,lo=.00655,hi=0.):
    q=t.copy()
    f=q[i].copy()
    n=normal(f)
    wa=f[:,:,:2]
    h=f[:,:,2]
    z0=h.min(1)[:,None];z1=h.max(1)[:,None]
    z=(z1-h)/(z1-z0)
    wa+=n[:,None,:2]*(lo*z+hi*(1-z))[:,:,None]
    q[i]=f
    return q
def patches(t,l,flashing=.037,margin=.00045):
    P,_,z,_=skin(t)
    normals=normal(t)
    height=t[:,:,2]
    H=height.mean(1)
    patches=[];remove=[];records=[]
    whole=sh.union_all([p for _,p in P],grid_size=.00001)
    for h in [25.8,28.,30.2,17.3]:
        ids=np.flatnonzero((normals[:,2]>.999999)&(abs(H-h)<.0002))
        env=sh.union_all([p for v,p in P if v==h])
        old=sh.union_all(sh.polygons(t[ids,:,:2]),grid_size=.00001)
        crown=env.buffer(-.017,join_style=2)
        # Keep the cap inside the higher deck along the three internal steps.
        casing=sh.difference(env.buffer(flashing,join_style=2),whole,grid_size=.00001)
        sheet=sh.union_all([casing,sh.difference(env,crown,grid_size=.00001)],grid_size=.00001)
        region=sh.union_all([old,sheet],grid_size=.00001)
        if margin:
            region=sh.union_all([region,sh.difference(region.buffer(margin,join_style='mitre',mitre_limit=2),whole)],grid_size=.00001)
        if h==17.3:region=sh.intersection(region,sh.box(-80.,-80.,80.,-43.),grid_size=.00001)
        # Keep the inner return on the exact 17 mm line at each step.
        region=sh.difference(sh.union_all([region,env],grid_size=.00001),crown,grid_size=.00001).simplify(.000035)
        if h==30.2:
            junction=sh.box(-9.6771,-39.3035,-9.6651,-39.2915)
            region=sh.union_all([region,junction],grid_size=.00001).simplify(.00001)
        x=np.concatenate([tri(p,h)for p in sh.get_parts(region)if p.area>1.e-7])
        note=dict(z=h,source=len(ids),final=len(x),old=old.area,after=region.area)
        records.append(note);patches.append(x);remove.extend(ids)
    return np.array(remove),np.vstack(patches),records
