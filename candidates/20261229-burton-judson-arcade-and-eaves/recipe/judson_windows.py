"""Panel sections at the two courts and along the stone dressings."""
from plane_clip import *
from pane_occlusion import opaque
from judson_gable import K,join
def fit(d,stone,l,out=None,angular=True):
    r=stone if l==2 else d
    body=asset(r,K,l);m=limits(Mesh(body.p,body.t));a=windows(d,K,l);w=readmesh(d,K,l,'_Win');group(w)
    moves=join(d)[1]if l==2 else {}
    # Test every panel on its prospective plane, including all 32 translations.
    t=a.tri.copy()
    for i,v in moves.items():t[w.groups[i]]+=v
    u=to_mesh(t)
    pending,curved=crossings(m,u)
    assert not curved and set(u.groups)==set(w.groups)
    print('level',l,'panels',len(pending),'moves',len(moves),'pre-length',round(sum(pending.values()),4),flush=True)
    rows={};dropped=[];new=[];uv=[];groups=[];masked=defaultdict(list)
    for i in sorted(set(pending)|set(moves)):
        ix=u.groups[i];v=t[ix];n=u.n[i];q=a.q[ix]
        if i not in pending:
            face=v;info=dict(translation_only=True)
        else:
            valley=i==(856 if l==2 else 895)
            face,q,removed,info=project(m,v,q,n,roof=valley)
            assert len(face) and len(removed) and info['delta']<.00005,(i,info)
            assert np.min(normal(face)@n)>.999999
            q,err=resolve_u(q)
            assert err<=.000245
            if err:print('shift',l,i,err,flush=True)
            stat=validate(m,v,removed,n)
            info.update(u_adjust=err,normal_probes=stat,valley=valley)
            if not stat['valid']:assert valley or (l==2 and i==565),(l,i,stat)
            assert np.max(abs(n-n.round()))<.00001
            masked[tuple(n.round().astype(int).tolist())].append(removed)
            result=section(near_faces(m,v),face,n,.00010)
            assert result is not None and result.length<.0001,(l,i,result)
        rows[str(i)]=info
        dropped.extend(ix);new.extend(face);uv.extend(q);groups.extend([i]*len(face))
    after=np.concatenate([np.delete(a.q,dropped,axis=0),np.asarray(uv)])
    a2=measure(after);h=measure(after.astype('f2').astype('f8'))
    print('UV',len(a.q),'to',len(after),a2,h,flush=True)
    assert sign_ok(after) and all(v['intersections']==v['small']==0 for v in [a2,h])
    tests={}
    if angular:
        for axis,pieces in sorted(masked.items()):
            z=opaque(m,np.vstack(pieces),np.array(axis),density=11,num=32)
            tests[str(axis)]=z
            print('visibility',axis,z,flush=True)
            assert not z['escaped'],(l,axis)
    report=dict(level=l,all_windows=len(w.groups),pre_section=round(sum(pending.values()),7),
            cut=len(pending),translated=len(moves),trim_m2=round(sum(r.get('trim',0.)for r in rows.values()),6),
            panels=rows,angular=tests,actual=a2,half=h)
    if out:
        report['fbx']=a.write(out/'edits',dropped,np.array(new),np.array(uv),flat(np.array(new)),sections=groups,eps=1e-8)
        savej(out/'records'/K/('pane-'+str(l)+'.json'),report)
    return report
def build(d,stone,out):
    for l in (2,1,0):fit(d,stone,l,out)
if __name__=='__main__':build(*map(P,sys.argv[1:4]))
