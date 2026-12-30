"""Separate hard points only where the native imported vertex normal actually reversed."""
from crease_fix import split
from geo import *
from hashlib import sha256
def correct(d,native,k,output,levels=(0,1,2)):
    idx=j(d/'index.json')[k]
    reports={}
    for l in levels:
        name=idx['base']+suf(l)+'.fbx'
        f=d/'staged'/k/name
        obs=j(native/k/(name+'.json'))
        assert obs['sha256']==sha256(f.read_bytes()).hexdigest()==idx['final'][name]
        assert obs['authored']['count']==0
        faces=obs['risk']['faces']
        if not faces:continue
        seeds=[[i,r]for i in faces for r in range(3)]
        v=split(f,output/'edits'/k/name,seeds)
        assert v and v['new_point_ids']>0
        print('split',k,l,len(faces),v['new_point_ids'],v['delta_bytes'],flush=True)
        reports[name]=dict(measured=obs,change=v)
    if reports:savej(output/'records'/k/'split.json',reports)
    return reports
if __name__=='__main__':
    d,out=map(P,sys.argv[1:3])
    for k in j(d/'subset.json'):correct(d,d/'normals',k,out,[1] if len(sys.argv)>3 else [0,1,2])
