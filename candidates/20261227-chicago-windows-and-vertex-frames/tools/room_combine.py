from room_islands import *
def read(root,k):
    data=[fbx(root,k,i,'_Win')for i in range(3)]
    files=[a.name for a,b in data];M=[b for a,b in data];Q=[m.uv for m in M]
    q=np.concatenate(Q)
    c=components_uv(q);level=np.repeat(np.arange(3),[len(x)for x in Q])
    return files,M,Q,q,c,level
def mixed(root,k,rigid,seed):
    files,M,Q,q,c,level=read(root,k)
    d=j(Path(rigid)/'records'/(k+'-Win.json'))
    def group(src):
        af=np.load(Path(src)/k/'Win.npz')
        return np.concatenate([af[n]for n in files])
    part=group(Path(rigid)/'partial')
    complete=group(Path(seed)/'plans')
    x=part.copy()
    left=np.isin(c,d['missed']);x[left]=complete[left]
    return files,M,Q,q,c,level,x,d['missed']
def report(M,q,level,x):
    Y=[x[level==i]for i in range(3)]
    issue=0
    for v in ('f4','f2'):
        value=x.astype(v).astype('f8')
        issue+=int((area2(value)*area2(q)<=0).sum())
        issue+=int((np.floor(value*5)!=np.floor(q*5)).sum())
        for i in range(3):
            rec=measure(value[level==i])
            issue+=rec['intersections']+rec['small']
    stats=projected(M,Y)
    print('issues',issue,[np.round([v['lost_m2'],v['shift_100ppm_m2'],v['old_different_m2'],v['new_different_m2'],v['max_change']*4096],7).tolist()for v in stats],flush=True)
    return issue,stats
if __name__=='__main__':
    for k,seed in [('Columbia/HavemeyerHall','uvPlanC'),('Columbia/SchermerhornHall','uvPlanB')]:
        files,M,Q,q,c,level,x,left=mixed(Path('after25'),k,'uvPlanR',seed)
        print(k,left)
        report(M,q,level,x)
