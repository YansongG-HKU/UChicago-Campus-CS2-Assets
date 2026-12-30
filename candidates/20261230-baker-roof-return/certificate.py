"""Re-evaluate both mutually exclusive dining-hall exports, the original shared frame and its current neighbour."""
import sys,json,csv,hashlib
from pathlib import Path as P
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from bk_union import assembly
from bk_joinery import *
from bk_level import local,alpha_grade
from edge_mips import probe
from bk_screen import plan
from grade_exposure import rows
from planeaudit import test
from cn_seam import check_seam
from surface import topology
from precision import overlap
from PIL import Image
coords=pkg/'fixed/placement-metres.json'
reference=root/'control'
from baker_edge_audit import validate,final
residence=root/'residence'
def stacked(uv):
    unique,weights=np.unique(uv,axis=0,return_counts=True)
    import shapely as sh
    p=sh.polygons(unique)
    own=sh.area(p)
    largest=float(own[weights>1].max(initial=0.))
    pairs=int(np.where(own>1.e-9,weights*(weights-1)//2,0).sum())
    tree=sh.STRtree(p)
    for k in range(0,len(p),64):
        a,b=tree.query(p[k:k+64]);a+=k
        lower=a<b;a=a[lower];b=b[lower]
        c=sh.area(sh.intersection(p[a],p[b]))
        largest=max(largest,float(c.max(initial=0.)))
        pairs+=int(np.where(c>1.e-9,weights[a]*weights[b],0).sum())
    return dict(pairs_gt_1e_minus_9=pairs,max_area=largest)
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def paired_images():
    rel=pkg/'fixed'
    indices={}
    with (rel/'frames.csv').open()as f:
        for row in csv.DictReader(f):
            k=row['key'];folder=row['view'];filename=row['frame']
            proof=rel/'views'/k.split('/')[1]/folder/(filename+'.webp')
            assert sha(proof)==row['sha256']
            for g in [proof,root/'renders-paired'/k/folder/(filename+'.png')]:
                with Image.open(g)as im:assert hashlib.sha256(im.convert('RGB').tobytes()).hexdigest()==row['rgb_sha256']
            indices[folder,filename]=row['rgb_sha256']
    assert len(indices)==30
    return len(indices)
def views(d,l,large=False):
    tests=[(571,16,(.15,1.,7.,19.,31.,58.,81.))]
    if large:tests.extend([(756,23,(.07,.68,3.3,10.7,19.7,31.,47.,68.,82.)),(1017,24,(.051,.82,2.7,7.7,19.57,27.,36.1,50.,66.,86.)),(1197,31,(.18,1.8,6.1,11.,22.,48.2,63.1,78.2,89.5))])
    out=[]
    for q in tests:
        data=rows(d,K,l,*q)[1]
        out.append(dict(directions=q[1]*len(q[2]),pixels=q[0],report=data))
    print('angles',d.name,l,[(z['report']['above_1mm'],z['report']['through_above_1mm']) for z in out],flush=True)
    return out
def audit(d,paired):
    old=root/('paired-before'if paired else 'before')
    layers=[]
    for l in range(3):
        after=readmesh(d,K,l);before=readmesh(old,K,l);w=readmesh(d,K,l,'_Win')
        b=plan(reference,paired) if l==2 else near(reference,l==1,paired)
        if l==2:
            assert np.max(abs(b.t-before.tri))<.00003
            b.t=final(raw(old,K,0),raw(old,K,2),reference,paired)
        assert np.max(abs(b.t-after.tri))<.00003
        pts=windows(after,w,85)
        pre=windows(before,readmesh(old,K,l,'_Win'),85)
        hits,curved=cross(after,w)
        assert not hits and not curved and not any(pts['edges'].values()),pts
        assert not pts['no_support']and not pts['near']and not pts['below_7mm']and not pts['rear_bad']
        st={sign:row['count']for sign,row in test(after).items()}
        assert not any(st.values()),st
        original=raw(reference,K,0 if l==1 else l)
        shell=np.flatnonzero(b.desc=='envelope')
        outer=original.tri[b.ref[shell]]
        delta=float(abs(outer-after.tri[shell]).max())
        assert delta<.000035
        shade=topology(after.p,after.t,.00001)
        assert not shade['wrong_pair']and not shade['collapsed_edges']and not shade['repeated_triangles']
        left=loose(after)[1]
        record=dict(original_faces=len(before.t),body=len(after.t),original_loose=len(loose(before)[1]),loose=len(left),
            geometry=shade,station_count=len(shell),max_shell_delta_m=round(delta,10),
            wall_planes=st,parts=Counter(b.desc.tolist()),window_before=pre,window_after=pts,
            previous_overlap=[stacked(before.uv.astype(dt).astype('f8'))for dt in ('f4','f2')],
            overlap=[overlap(after.uv.astype(dt).astype('f8'))for dt in ('f4','f2')])
        print('body',d.name,l,len(left),record['geometry'],flush=True)
        assert not left
        assert not any(c['pairs_gt_1e_minus_9']for c in record['overlap'])
        if paired:
            record.update(previous_pair=assembly(old,residence,l,coords),current_pair=assembly(d,residence,l,coords))
            a=record['current_pair']
            assert not a['samples']['uncovered_back']and not a['samples']['through']
            assert not a['blender']['crossing']and not a['double']['crossing']
            assert not a['orientation']['1']['miss']and not a['orientation']['1']['inward']
        else:
            record.update(before_directions=views(old,l),after_directions=views(d,l,l==2))
            for obs in record['after_directions']:
                assert not obs['report']['above_1mm']
        layers.append(record)
    stats=j(d/'cache'/K/'reopen.json')
    totals=[]
    for l in range(3):
        stem='BakerDining'+suf(l)
        totals.append(sum(stats[stem+tag+'.fbx']['triangles']for tag in ('','_Win','_Gra')))
    assert totals[1]*2<totals[0]and totals[2]<=500
    assert layers[1]['body']*2<layers[0]['body']and layers[2]['body']<=500
    grade=alpha_grade(d,K)
    for l in '012':assert not grade[l]['open_below_m2']
    for l in ('01','12','02'):assert not grade[l]['lost_contact_m2']and not grade[l]['new_contact_m2']
    refs=j(old/'index.json')[K]['final']
    files=j(d/'index.json')[K]['final']
    stable=[n for n,h in files.items() if refs[n]==h]
    assert set(refs)==set(files)
    assert all(n in stable for n in refs if '_Win'in n or '_Gra'in n or n.endswith('json'))
    heights=local(d,reference)
    for rec in heights:
        assert not rec['step']['missing']and not rec['step']['off_grade']
        assert not rec['portal']['front_lt3mm']and not rec['portal']['rear_lt3mm_or_lost']
        for name in ('tread','west','east'):
            item=rec['vs_near'][name]
            assert not item['lost']and not item['gained']and item['max_m']<.0001
    screen=probe(reference,d,paired,b.t)
    for r in screen.values():assert min(r['low'])>.5
    fine=validate(d,old,reference,paired)
    return dict(filtered=fine,layers=layers,combined=totals,unchanged=stable,old_grades=alpha_grade(old,K),grades=grade,
           mipmaps=screen,levels=heights,previous_levels=local(old,reference))
result=dict(seam=check_seam(residence,root/'after',root/'paired-after',coords),images=paired_images())
for name,combined in [('after',False),('paired-after',True)]:result[name]=audit(root/name,combined)
result=json.loads(json.dumps(result,allow_nan=False))
if (pkg/'contact.json').is_file():assert result==j(pkg/'contact.json')
else:savej(root/'contact.json',result)
known=j(pkg/'operation-digests.json');files={}
for f in sorted((root/'generation').glob('*/records/**/*.json')):
    rel=f.relative_to(root/'generation').as_posix().replace('/records/','/')
    g=pkg/'operations'/rel
    assert j(g)==j(f)
    files[rel]=sha(g)
assert known==files
print('Verified both versions, per-tier SHA, grade, window, assembly and hard-point operations.',flush=True)
