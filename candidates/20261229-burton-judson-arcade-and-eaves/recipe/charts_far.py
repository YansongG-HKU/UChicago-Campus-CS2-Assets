"""Plan distant UVs on planar islands, test intersections and repair subpixel slivers."""
import numpy as np
import xatlas,shapely
from chart import area2
from uv_study import footprint
from glass_metrics import measure

def compact(v,t,size,padding=5):
    atlas=xatlas.Atlas()
    atlas.add_mesh(v.astype('f4'),t.astype('u4'))
    chart=xatlas.ChartOptions()
    chart.max_iterations=2
    chart.normal_deviation_weight=6.
    chart.normal_seam_weight=1.
    chart.fix_winding=False
    pack=xatlas.PackOptions()
    pack.resolution=size
    pack.padding=padding
    pack.bilinear=True
    pack.rotate_charts=True
    pack.rotate_charts_to_axis=True
    atlas.generate(chart,pack)
    vm,ids,uv=atlas[0]
    assert np.array_equal(vm[ids],t)
    assert np.isfinite(uv).all()
    q=uv[ids].astype('f8')
    # Leave an atlas-edge gutter even when the importer samples with repeat wrapping.
    q=(q-.5)*(1-2*padding/size)+.5
    q=q.astype("f4").astype("f8")
    # Repair invalid charts in both original and simulated half precision.
    bad=np.zeros(len(t),bool)
    for coords in (q,q.astype('f2').astype('f8')):
        small=abs(area2(coords))<=2.1e-9
        bad|=small
        polys=shapely.polygons(coords)
        i,j=shapely.STRtree(polys).query(polys)
        m=(i<j)&~small[i]&~small[j]
        i,j=i[m],j[m]
        pair=shapely.area(shapely.intersection(polys[i],polys[j]))>1e-9
        if pair.any():
            j=np.where(abs(area2(coords[i]))<abs(area2(coords[j])),i,j)
            bad[j[pair]]=True
    # Tiny precision islands use their own allocated charts, distinct from one another.
    if bad.any():
        for dim in (32,16,8,4):
            used=footprint(q[~bad],size,dim,margin=max(2,dim//3))
            avail=np.argwhere(~used)[:,::-1]*dim
            if len(avail)>=bad.sum():break
        assert len(avail)>=bad.sum()
        coords=(avail[:bad.sum(),None]+np.array([[.22,.22],[.78,.22],[.22,.78]])*dim)/size
        q[bad]=coords
    q=q.astype('f4').astype('f8')
    assert q.min()>0 and q.max()<1
    metrics=measure(q)
    assert metrics['small']==metrics['intersections']==0,metrics
    return q,dict(charts=atlas.chart_count,extent=[int(atlas.width),int(atlas.height)],repair=int(bad.sum()),metrics=metrics)
