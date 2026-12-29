from course_field import *
def refine_end(root,out,base,grid=4):
    s=np.load(base/'geo'/(K+'.npz'));t=s['p'][s['t']];names=s['names']
    layers={name:t[names==name]for name in dict.fromkeys(names)}
    posts=layers['columns']
    # The two side piers on every portal keep the silhouette. The middle pier is baked from LOD1.
    take=np.abs(abs(posts[:,:,1].mean(1))-18)>.5
    assert (~take).sum()==32
    layers['columns']=posts[take]
    a=asset(root,K,1)
    units=[];anchors=[]
    for g,ids in a.groups.items():
        p=a.tri[ids]
        lo,hi=bounds(p);c=(lo+hi)*.5
        if len(ids)!=12 or abs(hi[2]-lo[2]-.215)>.0001 or abs(hi[0]-lo[0]-2.26)>.0001 or abs(c[1])<25.19:continue
        side=np.sign(c[1])
        assert abs(np.max(abs(p[:,:,1]))-25.42)<.0001
        # Slope on the smallest threshold, using the existing span, projection and height.
        # The two faces that meet the floor and wall use those surfaces as returns.
        t=solid([[25.144*side,0.],[25.42*side,0.],[25.144*side,hi[2]]],lo[0],hi[0],0)
        use=(abs(normal(t)[:,1])<.999)&(normal(t)[:,2]>-.999)
        assert use.sum()==4
        units.append(t[use]);anchors.append(g)
    assert len(units)==8
    layers['sill']=np.vstack(units)
    z=store(out,K,layers)
    line=check(soup(z))
    t0=tags(z,(.0005,))[0]
    assert not any(z[t0==i,:,2].min()>.01 for i in np.unique(t0))
    assert not line['same']['count'],line
    savej(out/'sills.json',dict(anchors=anchors,planar=line))
    class Final(Rich):
        density={**Rich.density,'sill':.62}
        reach={**Rich.reach,'sill':(.26,.54,.01)}
    Final(root,out/'geo',out,K,1024,5).apply(grid)
if __name__=='__main__':refine_end(*map(Path,sys.argv[1:4]))
