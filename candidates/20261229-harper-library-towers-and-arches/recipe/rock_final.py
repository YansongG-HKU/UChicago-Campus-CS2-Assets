"""Build a closed main envelope with separate attached masonry at measured stations of Rockefeller Chapel.
Plan coordinates are the raw FBX positions after the same import rotation as the previous candidate.
"""
from base_footprint import *
from building_parts import OrderedDict,oriented
from surface import topology
from building_parts import solid
import manifold3d as ma
from support_scan import clusters
from planeaudit import test
def prism(poly,z,Z,ax=2):
    t=solid(poly,z,Z,ax)
    p,i=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
    h=ma.Manifold(ma.Mesh64(vert_properties=p,tri_verts=i.reshape(-1,3).astype('uint64')))
    assert h.volume()>0
    return h
def cub(x,y,z,X,Y,Z):
    assert X>x and Y>y and Z>z
    return ma.Manifold.cube((X-x,Y-y,Z-z)).translate((x,y,z))
def hull(*sets):
    u=ma.Manifold.hull_points(np.concatenate([np.asarray(v,'f8').reshape(-1,3)for v in sets]))
    assert u.volume()>0
    return u
def xy(x,y,X,Y,z):return [[x,y,z],[X,y,z],[X,Y,z],[x,Y,z]]
def extract(m):
    r=m.to_mesh64();p=np.asarray(r.vert_properties)[:,:3]
    return p[np.asarray(r.tri_verts)]
def unite(objects):
    return ma.Manifold.batch_boolean(objects,ma.OpType.Add).as_original().simplify(.00001)
