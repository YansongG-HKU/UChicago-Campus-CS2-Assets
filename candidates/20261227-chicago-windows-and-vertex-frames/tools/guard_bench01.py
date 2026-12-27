"""Portable positive-area UV repair for the primary mesh only.
One pass per shared texture group. An unsuccessful reservation never enters the delivery tree."""
from guard25_01 import *
import traceback,re
def run(root,dst,plan,rx):
    idx=j(root/'index.json')
    plans=j(plan)
    for k,levels in plans.items():
        if not re.search(rx,k):continue
        key=idx[k]['base'];stem=root/'staged'/k
        settings=j(stem/'settings.json')['sharedAssets']
        for tag,d in levels.items():
            if 'failed'in d:continue
            path=dst/'records'/(k+'-'+tag+'.json')
            if path.exists():continue
            try:
                ind=[0,1]if int(tag)==0 else [2]
                if 0 in ind:
                    assert all(settings[key+'_LOD1_'+r+'.png']==key+'_'+r+'.png'for r in ROLES)
                v=repair(root,k,ind,d['S'],dst)
                assert v is not None
                save(path,v)
                print('DONE',k,tag,v['touched'],flush=True)
            except Exception as e:
                print('FAILED',k,tag,repr(e),flush=True)
                traceback.print_exc()
if __name__=='__main__':run(*map(Path,sys.argv[1:4]),sys.argv[4])
