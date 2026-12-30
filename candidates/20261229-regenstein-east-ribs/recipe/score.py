"""Screen linear-light area averages only. No editable image data produced."""
from pathlib import Path as P
import numpy as np, json,sys
from PIL import Image
from palette import srgb_decode,srgb_encode
from scipy.ndimage import gaussian_filter
def read(p):
    with Image.open(p)as f:return srgb_decode(np.asarray(f.convert('RGB')).astype('f8'))
def screen(p,w):
    h=round(w*p.shape[0]/p.shape[1])
    def weights(x,y):
        i=np.arange(x)[None,:];b=np.arange(y)[:,None]*(x/y)
        return np.maximum(0,np.minimum(i+1,b+x/y)-np.maximum(i,b))/(x/y)
    a=weights(p.shape[0],h);b=weights(p.shape[1],w).T
    return srgb_encode(np.stack([a@z@b for z in p.transpose(2,0,1)],2))
def compare(x,y):
    e=abs(x-y);a,b=x.mean(-1),y.mean(-1)
    g=lambda v:gaussian_filter(v,1.5,mode='reflect')
    l,m=g(a),g(b)
    ss=(2*l*m+2.55**2)*(2*(g(a*b)-l*m)+7.65**2)/((l*l+m*m+2.55**2)*(g(a*a)+g(b*b)-l*l-m*m+7.65**2))
    return dict(mae=round(float(e.mean()),5),q95=round(float(np.quantile(e,.95)),3),ssim_luma=round(float(ss.mean()),6))
def main(folder,views,website=None):
    result={}
    for v in views:
        src=folder/v
        if not (src/'trial2.png').exists():continue
        raw=[read(src/(tag+'.png'))for tag in ['old1','old2','trial2']]
        result[v]={}
        for w in [96,160,240,384]:
            base,old,new=[screen(a,w)for a in raw]
            r={k:compare(base,x)for k,x in [('before',old),('after',new)]}
            result[v][w]=r
            if w in [160,240]:print(v,w,*[[m['mae'],m['ssim_luma']]for m in r.values()])
    if website:website.write_text(json.dumps(result,indent=1)+'\n')
    return result
if __name__=='__main__':
    p=P(sys.argv[1]);k=sys.argv[2]
    main(p/'renders'/k,sys.argv[3:],p/'projected.json')
