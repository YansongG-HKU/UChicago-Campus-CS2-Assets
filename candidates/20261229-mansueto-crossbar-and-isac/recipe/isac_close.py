"""Match each rectangular assembly to its actual opaque wall while retaining the room planes."""
from is_support_study import leaves,I
from isac_far import *
from surface import Asset
from proper_cuts import compare
def ordered_boundary(t):
    p=t.reshape(-1,3)
    near=cKDTree(p).query_ball_point(p,.000015)
    ids=np.array([min(q)for q in near]).reshape(-1,3)
    edges=Counter(zip(ids.ravel(),np.roll(ids,-1,axis=1).ravel()))
    assert max(edges.values())==1
    link={int(i):int(k)for i,k in edges if (k,i)not in edges}
    l=[min(link)]
    while link[l[-1]]!=l[0]:
        l.append(link[l[-1]])
        assert len(l)<=len(link)
    assert len(l)==len(link)
    return p[l]
def tint(tiles,t,src,role):
    a=tiles.source;colors={}
    for k in ROLES:
        s=encode(sample(np.asarray(Image.open(texture(a,k))),a.q[src].mean(1),k))
        v=np.rint(np.median(s,axis=0)).astype('u1')
        if k=='Normal':v[:3]=[128,128,255]
        colors[k]=v
    def sampler(u,v,M,w,h):
        return {k:np.tile(x,(len(u),1)) for k,x in colors.items()}
    # Same texture for both source levels. Private, padded UV cells within a common tint.
    result=[]
    for l in [0,1]:
        T=np.array(t[l]);uv=[]
        for b in range(0,len(T),1024):
            piece=T[b:b+1024];ix=np.arange(len(piece))
            start=np.c_[ix%32,ix//32]*[6,9]
            dims=[6*min(32,len(ix)),int(np.ceil(len(ix)/32))*9]
            coord=(start[:,None,:]+np.array([[1,1],[5,1],[1,8]]))/dims
            uv.extend(tiles.add(role+'-%d-%d'%(l,b),piece,coord,[dims],sampler))
        result.append(np.array(uv))
    return result,{k:x.tolist()for k,x in colors.items()}
def local(axis,sign):
    # Right-handed facade coordinates: depth, horizontal, vertical.
    v=np.zeros(3);v[axis]=sign
    return np.column_stack([v,np.cross([0.,0.,1.],v),[0.,0.,1.]])
def band(t,station):
    # Keep the outer and inner front stations of the existing mid border.
    l,h=bounds(t)
    y0,z0=l[1:];y1,z1=h[1:];front=h[0]
    assert np.ptp(t[:,:,0])<.00004 and front-station>.15
    inner=rect(front,y0+.17,y1-.17,z0+.17,z1-.17)
    # The full front strip has T joints. Its union must equal the new rectangular annulus.
    orig=sh.union_all(sh.polygons(t[:,:,1:]))
    expected=sh.box(y0,z0,y1,z1).difference(sh.Polygon(inner[:,1:]))
    err=orig.symmetric_difference(expected).area
    assert err<.00013,(l,h,err)
    rear=station-.00030
    ring=[rect(rear,y0,y1,z0,z1),rect(front,y0,y1,z0,z1),inner,
          rect(front-.062,y0+.084,y1-.084,z0+.084,z1-.084),rect(rear,y0+.084,y1-.084,z0+.084,z1-.084)]
    return sealed(np.vstack([strip(u,v)for u,v in zip(ring,ring[1:]+ring[:1])]))
def draft(d,a):
    m=readmesh(d,I,a.level);g=group(m)
    w=readmesh(d,I,a.level,'_Win')
    pending=leaves(m);skin=defaultdict(list);sections=defaultdict(list)
    reduced=[];q=[];extra=[];groups=[];r=[];held=[];part=0;diag=[]
    def add(role,t):
        nonlocal part
        skin[role].extend(t);sections[role].extend([part]*len(t));part+=1
    def replace(ids,v):
        nonlocal part
        assert np.min((a.n[ids]*flat(a.tri[ids])).sum(2))>.99998
        reduced.extend(ids);extra.extend(v);q.extend(a.q[ids]);groups.extend([part]*len(v));part+=1
    for ix,lo,hi,ax,back in pending:
        if not back:
            held.append(int(ix[0]));continue
        assert len(back)==1 and len(back[0][2])==1
        count,sg,z=back[0];station=z[0][0];M=local(ax,sg)
        root=int(ix[0]);ids=a.groups[root]
        t=a.tri[ids]@M
        if len(ids)in (1,2,21):
            # The two diagonals of each corner light were 12 mm apart.
            # Retain the measured plane 6 mm behind the room layer.
            corner=len(ids)==1
            if corner:
                if root in diag:continue
                match=[int(r[0][0])for r in pending if len(r[0])==1 and abs(r[1][2]-lo[2])<.01]
                assert len(match)==2
                diag.extend(match)
                t=a.tri[match]@M
                assert abs(np.ptp(t[:,:,0])-.012)<.00004
                t[:,:,0]=t[:,:,0].max()
                replace(match,t@M.T)
            border=ordered_boundary(t)
            assert len(border)==(23 if len(ids)==21 else 4)
            rear=station-.0003
            # The arch has two real, nested panels. The upper relief ends on the door.
            if root in (6474,2540):rear=31.6547
            lower=border.copy();lower[:,0]=rear
            assert np.min(border[:,0]-lower[:,0])>.032
            side=strip(lower,border)@M.T
            role='wood'if root in (6473,2539)else 'stone'if root in (6474,2540)else 'tint'
            add(role,side)
            if corner:
                x=rect(rear,-6.4003,-6.05,lo[2],hi[2])
                add(role,x[[[0,2,1],[0,3,2]]]@M.T)
            r.append([root,'plate',float(rear),int(count)])
        elif len(ids)==8 and a.level:
            T=band(t,station)
            # The inside back of a rim sitting on solid stone cannot be seen.
            # Retain it where the window projects past the return.
            if count==35:T=T[:-8]
            add('stone',T@M.T)
            reduced.extend(ids)
            r.append([root,'rim',float(station),int(count)])
        elif len(ids)==48 and abs(np.ptp(t[:,:,0])-.17)<.00005:
            assert a.level==0
            # Shorten the measured gap at the back of the existing sill.
            # The sill stays below the lowest visible pane.
            bars=[int(i) for i in np.unique(g[ix]) if abs(np.ptp(a.tri[a.groups[i],:,2])-.27)<.0001 and abs(np.ptp(a.tri[a.groups[i],:,ax])-.27)<.0001]
            assert len(bars)==1
            s=a.groups[bars[0]];v=a.tri[s]@M;depth=v[:,:,0]
            plane=depth.min()
            assert .0448<plane-station<.156
            v[:,:,0][abs(depth-plane)<.00004]=station-.0003
            replace(s,v@M.T)
            r.append([root,'sill',float(station),int(count)])
        elif len(ids)in (48,144)and len(ix)in (60,144):
            # The five pairs of arch mouldings sit above the door panel.
            assert ax==1 and sg==1 and station==31.6
            v=t.copy();depth=t[:,:,0];x=depth.min()
            v[:,:,0][abs(depth-x)<.00004]=31.7297
            replace(ids,v@M.T)
            r.append([root,'moulding',31.73,int(count)])
        else:raise ValueError((root,len(ids)))
    assert len(set(reduced))==len(reduced)
    keep=~np.isin(np.arange(len(a.t)),reduced)
    assert len(diag)==4
    alltri=np.vstack([a.tri[keep],extra]+[skin[t]for t in sorted(skin)])
    new=Mesh(alltri.reshape(-1,3),np.arange(len(alltri)*3).reshape(-1,3))
    free=loose(new)[1];edges=classify(new,w)
    comp=compare(m,new,w)
    print(a.level,len(alltri),'free',len(free),'hits',edges['interior_over_1mm'],comp['nonplanar'],comp['new_length_m'],flush=True)
    for u in free[:12]:print(int(u[0]),len(u),desc(alltri[u]),flush=True)
    meta=dict(seats=r,split_diagonals=diag,held=held,intersection=edges,compare=comp)
    return reduced,keep,q,extra,groups,skin,sections,meta
def run(d,out):
    family=[asset(d,I,l)for l in [0,1]]
    trial=[draft(d,a)for a in family]
    if not out:return
    tiles=Spare(family[0],np.vstack([a.q for a in family]),2048,5)
    records={}
    for role,source in [('stone',family[0].groups[3497]),('wood',family[0].groups[6473]),('tint',np.array([15779,15839]))]:
        uv,summary=tint(tiles,[row[5][role] for row in trial],source,role)
        records[role]=summary
        for l,(drop,keep,q,extra,groupids,skin,sections,meta) in enumerate(trial):
            q.extend(uv[l]);extra.extend(skin[role]);groupids.extend(sections[role])
    for a,(drop,keep,q,extra,gs,skin,sections,meta) in zip(family,trial):
        t=np.array(extra);u=np.array(q);assert len(t)==len(u)==len(gs)
        assert not unsafe(u).any()
        assert not meta['compare']['nonplanar'] and meta['compare']['new_length_m']==0.
        meta['export']=a.write(out/'edits',drop,t,u,flat(t),sections=gs,eps=1.e-8)
        savej(out/'records'/I/('openings-%d.json'%a.level),meta)
    savej(out/'records'/I/'glazing-chart.json',dict(tints=records,atlas=tiles.save(out/'edits')))
if __name__=='__main__':run(P(sys.argv[1]),P(sys.argv[2])if len(sys.argv)>2 else None)
