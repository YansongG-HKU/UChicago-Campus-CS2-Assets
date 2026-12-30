from reg_fit import *
from crease_fix import split
from hashlib import sha256
def isolate(d,records,out):
    for l in (0,1):
        a=asset(d,R,l);f=a.f
        doc=j(records/R/(a.name+'.json'))
        assert doc['sha256']==sha256(f.read_bytes()).hexdigest()
        ix=doc['risk']['faces']
        if not ix:continue
        s=np.c_[np.repeat(ix,3),np.tile(np.arange(3),len(ix))]
        op=split(f,out/'edits'/R/a.name,s)
        assert op and op['new_point_ids']>0
        print('isolate',l,len(ix),op['new_point_ids'],op['delta_bytes'])
        savej(out/'records'/('normals'+str(l)+'.json'),dict(trigger=ix,**op))
