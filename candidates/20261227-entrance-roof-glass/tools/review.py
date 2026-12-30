"""Read-only, per-asset checks against actual exported bytes and Blender readback."""
from pathlib import Path
import json,sys,csv,hashlib
import numpy as np
from PIL import Image
from delta import members
def j(f):return json.loads(f.read_text())
def save(f,row):
    f.parent.mkdir(parents=True,exist_ok=True)
    f.write_text(json.dumps(row,indent=1,ensure_ascii=False)+'\n')
def csvout(f,rows):
    f.parent.mkdir(parents=True,exist_ok=True)
    with f.open('w',encoding='utf8',newline='') as fd:
        doc=csv.DictWriter(fd,fieldnames=rows[0],lineterminator='\n')
        doc.writeheader()
        doc.writerows(rows)
def lod(n):return 1 if '_LOD1' in n else 2 if '_LOD2' in n else 0
def stats(a):
    r=a['roof']
    return dict(plan_step_m=a['plan_step_m'],bounds_m=a['bounds_m'],ground=a['ground'],roof=r,
        silhouette_min=[min(v['iou'][i] for v in a['views']) for i in range(2)],
        silhouette_mean=[round(np.mean([v['iou'][i] for v in a['views']]),6) for i in range(2)])
def check(root,base,original,source,shade,maps,prior,prev,out):
    index=j(root/'index.json');before=j(original);archives=j(root/'archives.json')
    old_sh,new_sh=j(shade),j(root/'shading.json');old_map,new_map=j(maps),j(root/'mapscan.json')
    rows=[]
    for k,row in index.items():
        school,name=k.split('/')
        folder=root/'staged'/k;read=j(root/'cache'/k/'reopen.json')
        assert row['final']==members(folder)
        fa=[f for f in row['final'] if f.endswith('.fbx')]
        assert set(read)==set(fa)
        assert row['final']['settings.json']==hashlib.sha256((base/k/'settings.json').read_bytes()).hexdigest()
        images={}
        for n,h in row['final'].items():
            if not n.endswith('.png'):continue
            with Image.open(folder/n) as im:
                im.load()
                if '_LOD2' in n:assert im.width in (512,1024)
                images[n]=dict(mode=im.mode,width=im.width,height=im.height,sha256=h)
        a=j(prior/(k+'.json'));b=j(root/'outer'/(k+'.json'));c=j(root/'body'/(k+'.json'))
        sh={}
        for n,data in read.items():
            assert data['sha']==row['final'][n] and data['units_cm']>0
            assert data['zero']==data['bad_uv']==data['uv_1e12']==0,(k,n)
            path=k+'/'+n
            assert new_sh[path]['reversed_faces']==0,(k,n)
            sh[n]=dict(before=old_sh.get(path),after=new_sh[path])
            assert set(data['images'])<=images.keys()
        nm={}
        for n,data in images.items():
            if n.endswith('_Normal.png'):
                imp=k+'/'+n
                assert new_map[imp]['source_sha']==row['final'][n] and new_map[imp]['covered_neg']==0,k
                nm[n]=dict(before=old_map.get(imp),after=new_map[imp])
        body=[read[row['base']+suffix+'.fbx']['triangles'] for suffix in ('','_LOD1','_LOD2')]
        full=[sum(read[f]['triangles'] for f in fa if lod(f)==i) for i in range(3)]
        ba,bb=stats(a),stats(b)
        r=dict(asset=k,fbx=len(read),png=len(images),body0=body[0],body1=body[1],body2=body[2],all0=full[0],all1=full[1],all2=full[2],
             changed_files=sum(prev[k]['final'].get(n)!=h for n,h in row['final'].items())+len(set(prev[k]['final'])-set(row['final'])),
             source_zip_bytes=before[k]['zip_bytes'],zip_bytes=archives[k]['zip_bytes'],unpacked_bytes=archives[k]['bytes'],zip_sha256=archives[k]['zip_sha256'],
             reversed_faces_before=sum((x['before'] or {}).get('reversed_faces',0) for x in sh.values()),reversed_faces_after=0,
             normal_pixels_B_lt127_before=sum((x['before'] or {}).get('covered_neg',0) for x in nm.values()),normal_pixels_B_lt127_after=0,
             zmin0=b['bounds_m'][0][0][2],zmin1=b['bounds_m'][1][0][2],zmin2=b['bounds_m'][2][0][2],zmax0=b['bounds_m'][0][1][2],zmax1=b['bounds_m'][1][1][2],zmax2=b['bounds_m'][2][1][2],
             plan_gt1_before_m2=ba['roof'][1]['delta_gt_1m_m2'],plan_gt1_after_m2=bb['roof'][1]['delta_gt_1m_m2'],
             iou_min01=bb['silhouette_min'][0],iou_min12=bb['silhouette_min'][1],iou_mean12=bb['silhouette_mean'][1],
             far_side=images[row['base']+'_LOD2_Normal.png']['width'],fp16_zero_simulated=sum(v['uv_half_zero'] for v in read.values()),editor='NOT_RUN')
        rows.append(r)
        save(out/(k+'.json'),dict(record=r,original_zip=before[k],fbx=read,png=images,shading=sh,normals=nm,prior=ba,body=stats(c),complete=b))
    for school in sorted(set(k.split('/')[0] for k in index)):
        school_rows=[r for r in rows if r['asset'].split('/')[0]==school]
        csvout(out/(school+'.csv'),school_rows)
    csvout(out/'all.csv',rows)
    report={}
    for school in ['Chicago','Columbia','Penn','total']:
        subset=[r for r in rows if school=='total' or r['asset'].startswith(school+'/')]
        report[school]=dict(units=len(subset),changed_units=sum(r['changed_files']>0 for r in subset),
              totals={n:sum(r[n] for r in subset) for n in ['fbx','png','body0','body1','body2','all0','all1','all2','changed_files','source_zip_bytes','zip_bytes','unpacked_bytes','reversed_faces_before','normal_pixels_B_lt127_before','fp16_zero_simulated']},
              max_zip_asset=max(subset,key=lambda r:r['zip_bytes'])['asset'],max_zip_bytes=max(r['zip_bytes'] for r in subset),
              max_unpacked_bytes=max(r['unpacked_bytes'] for r in subset),over500_body=sum(r['body2']>500 for r in subset),over500_total=sum(r['all2']>500 for r in subset),
              increasing_body=[r['asset'] for r in subset if not r['body0']>=r['body1']>=r['body2']],
              increasing_total=[r['asset'] for r in subset if not r['all0']>=r['all1']>=r['all2']])
    save(out/'stats.json',report)
    print(report['total'])
if __name__=='__main__':
    args=list(map(Path,sys.argv[1:]))
    check(*args[:7],j(args[7]),args[8])
