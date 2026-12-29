import numpy as np
from PIL import Image
def rgb(p):return np.asarray(Image.open(p).convert('RGB')).astype('i4')
def compare(p,f):
    a=rgb(p);b=rgb(f)
    dc=np.max(abs(b-a),2)
    return dict(count=int((dc>0).sum()),large=int((dc>20).sum()),peak=int(dc.max()),mae=round(float(np.mean(abs(b-a))),6),
        light=int(np.sum((a.max(2)<12)&(b.mean(2)>30))),dark=int(np.sum((b.max(2)<12)&(a.mean(2)>30))))
