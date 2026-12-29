"""Only the body BaseColor alpha channel. The window, lighting and glass are independent layers."""
from geo import *
from PIL import Image
import hashlib
def texture(root,k,l):
    folder=root/'staged'/k
    stem=j(root/'index.json')[k]['base']
    lookup=j(folder/'settings.json').get('sharedAssets',{})
    u=stem+suf(l)+'_BaseColor.png'
    path=folder/lookup.get(u,u)
    if l==1 and not path.is_file() and u not in lookup:path=folder/(stem+'_BaseColor.png')
    assert path.is_file(),path
    return path
def examine(root,keys):
    result={};memo={}
    for k in keys:
        out=[]
        for l in range(3):
            f=texture(root,k,l);h=hashlib.sha256(f.read_bytes()).hexdigest()
            if h not in memo:
                with Image.open(f)as im:
                    a=im.getchannel('A')if 'A'in im.getbands()else None
                    memo[h]=dict(size=im.size,mode=im.mode,sha256=h,minimum=min(a.getextrema())if a else 255,
                         below_half=sum(a.histogram()[:128]) if a else 0,partial=sum(a.histogram()[1:-1]) if a else 0)
            out.append(dict(name=f.name,**memo[h]))
        result[k]=out
        if any(v['below_half']for v in out):print(k,*[v['below_half'] for v in out],flush=True)
    return result
if __name__=='__main__':
 d,out=map(P,sys.argv[1:3]);savej(out,examine(d,j(d/'index.json')))
