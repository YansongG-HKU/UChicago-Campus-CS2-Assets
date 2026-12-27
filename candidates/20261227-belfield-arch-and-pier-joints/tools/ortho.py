import numpy as np,ctypes as ct
from pathlib import Path
lib=ct.CDLL(str(Path(__file__).resolve().with_name('raster.so')))
lib.ortho.restype=None
lib.ortho.argtypes=[ct.c_int]*3+[ct.c_void_p]*4+[ct.c_int]
def raster(p,t,N=512,cull=0):
    p=np.ascontiguousarray(p,dtype='f4'); t=np.ascontiguousarray(t,dtype='i4')
    assert len(t)>0 and p.shape[1]==t.shape[1]==3 and 0<=t.min() and t.max()<len(p)
    h,w=(N,N) if isinstance(N,int) else N
    z=np.full((h,w),-np.inf,'f4')
    ids=np.full((h,w),-1,'i4')
    lib.ortho(w,h,len(t),p.ctypes.data,t.ctypes.data,z.ctypes.data,ids.ctypes.data,cull)
    return z,ids
def axes(az,el):
    a,e=np.deg2rad([az,el])
    eye=np.array([np.sin(a)*np.cos(e),-np.cos(a)*np.cos(e),np.sin(e)])
    right=np.array([np.cos(a),np.sin(a),0])
    return np.stack([right,np.cross(eye,right),eye],1)
def project(meshes,az,el,N=512):
    mat=axes(az,el)
    ps=[p @ mat for p,t in meshes]
    lo=np.min([p[:,:2].min(0) for p in ps],axis=0)
    hi=np.max([p[:,:2].max(0) for p in ps],axis=0)
    step=max(hi-lo)/(N-12)
    origin=(lo+hi)*.5-N*step*.5
    for p in ps:
        p[:,:2]=(p[:,:2]-origin)/step
    return ps,step,origin
def iou(a,b):
    return round(float((a&b).sum()/max(1,(a|b).sum())),6)
