"""Match received folders to real Blender records, then validate and summarize every package."""
from pathlib import Path
import csv,json,sys
from PIL import Image
from restore import sha
from delivery import ensure, paths
HERE=Path(__file__).resolve().parents[1]
def main(replay,readback,output):
    listing=json.loads((replay/'archives.json').read_text())
    index=json.loads((HERE/'patches/index.json').read_text())
    ensure(set(listing)==set(index) and len(index)==153,'incomplete school register')
    allowed={}
    evidence={}
    rows=[]
    for key,row in sorted(index.items()):
        school,asset=key.split('/')
        root=replay/'folders'/school/asset
        ensure(paths(root)==row['final'],key)
        check=json.loads((readback/school/(asset+'.json')).read_text())
        ensure(set(check)=={p.name for p in root.glob('*.fbx')},key)
        for n,v in check.items():
            ensure('error' not in v and v['sha256']==row['final'][n],n)
            ensure(v['tri']>0 and v['zero']==0 and v['missing_uv']==0 and v['unit']>0,n)
        pngs=list(root.glob('*.png'))
        for p in pngs:
            h=row['final'][p.name]
            if h not in allowed:
                with Image.open(p) as im:
                    im.load()
                    ensure(im.format=='PNG' and min(im.size)>0,p)
                    allowed[h]=[im.width,im.height,im.mode]
        aliases=json.loads((root/'settings.json').read_text())['sharedAssets']
        ensure(len(aliases)+len(pngs)==15,key)
        tiers=[row['base']+t+'.fbx' for t in ('','_LOD1','_LOD2')]
        bodies=[check[n] for n in tiers]
        totals=[sum(v['tri'] for n,v in check.items() if (1 if '_LOD1' in n else 2 if '_LOD2' in n else 0)==i) for i in range(3)]
        ensure(bodies[0]['tri']>=bodies[1]['tri']>=bodies[2]['tri'],key)
        def span(axis,bound):
            z=[a[bound][axis] for a in bodies]
            return round(max(z)-min(z),6)
        meshlog={n:{k:v for k,v in rec.items() if k not in ('sha256','edits','escapes','pre_overlay_path_edits')} for n,rec in check.items()}
        evidence[key]=meshlog
        a=listing[key]
        rows.append(dict(campus=school,asset=asset,kind='quad_segment' if school=='Penn' and asset.startswith('Quad') else 'asset',
             source=row['origin'],fbx=len(check),png=len(pngs),local_aliases=len(aliases),relocated_links=row['relocated_links'],
             original_standalone_bytes=row['before_bytes'],final_standalone_bytes=a['bytes'],zip_bytes=a['zip_bytes'],
             body_main=bodies[0]['tri'],body_mid=bodies[1]['tri'],body_far=bodies[2]['tri'],
             all_main=totals[0],all_mid=totals[1],all_far=totals[2],top_variation_m=span(2,'max_m'),
             bottom_variation_m=span(2,'min_m'),collapsed_uv=sum(v['collapsed_uv'] for v in check.values()),
             outside_uv_components=sum(v['outside_uv'] for v in check.values()),
             editor='pending',zip_sha256=a['zip_sha256']))
    output.mkdir(exist_ok=True)
    with (output/'assets.csv').open('w',newline='') as f:
        w=csv.DictWriter(f,list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)
    for n,obj in [('fbx-readback',evidence),('png-decoded',allowed)]:
        (output/(n+'.json')).write_text(json.dumps(obj,indent=1,sort_keys=True)+'\n')
    for c in ('Chicago','Columbia','Penn','all'):
        r=[q for q in rows if c=='all' or q['campus']==c]
        print(c,len(r),sum(x['kind']=='asset' for x in r),{k:sum(x[k] for x in r) for k in ['fbx','png','relocated_links','original_standalone_bytes','final_standalone_bytes','zip_bytes','collapsed_uv']})
        for k in ['zip_bytes','final_standalone_bytes']:
            a=sorted((x[k],x['asset']) for x in r)
            print(k,a[0],a[-1])
    print('Unique PNG decodes:',len(allowed))
if __name__=='__main__':
    main(*(Path(x).resolve() for x in sys.argv[1:]))
