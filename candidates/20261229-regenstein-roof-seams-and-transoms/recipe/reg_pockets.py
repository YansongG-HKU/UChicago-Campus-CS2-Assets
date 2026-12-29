from reg_fit import *
def notches(t,cells):
    n=normal(t);s=t[:,:,2].mean(1)
    top=[p for h,p in plan(t)]
    for k in [25.8,28.,30.2,17.3]:
        ids=(n[:,2]>.9999)&(abs(s-k)<.0001)
        top.append(sh.union_all(sh.polygons(t[ids,:,:2]),grid_size=.00001))
    roof=sh.union_all(top,grid_size=.00001)
    assert roof.geom_type=='Polygon' and len(roof.interiors)==12
    result=[]
    for r in roof.interiors:
        s=sh.Polygon(r)
        idx=sh.contains(cells,sh.point_on_surface(s))
        if not idx.any():continue
        v=cells[np.where(idx)[0][0]]
        print(round(s.area,5),round(v.area,5), np.round(r.bounds,4),round((v^s).area,5))
        if (v^s).area<.002:result.append(v)
    return result
