"""Create review plates and a cross-campus ledger from independently reimported FBXs."""
import csv,json,sys,re
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
def j(f):return json.loads(f.read_text())
def save(f,d):
    f.parent.mkdir(parents=True,exist_ok=True)
    f.write_text(json.dumps(d,indent=1)+'\n')
def font(size=18,bold=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if bold else '')+'.ttf',size)
navy='#112831'
teal='#046d63'
grey='#43616a'
def pretty(k):return re.sub(r'(?<=[a-z])(?=[A-Z])',' ',k.split('/')[-1])
def label(draw,x,y,text,s=17,col=navy,b=False):draw.text((x,y),text,font=font(s,b),fill=col)
def image_proof(k,images,dest):
    old,new=[Image.open(images/k/'overview'/(tag+'0.png')).convert('RGB') for tag in ('old','new')]
    a,b=np.asarray(old).astype(int),np.asarray(new).astype(int)
    diff=abs(a-b)
    result=dict(mean_abs=float(diff.mean()),max_abs=int(diff.max()),pixels_greater_5=int((diff.max(2)>5).sum()),
                image_pixels=int(np.prod(a.shape[:2])))
    w,h=old.size
    doc=Image.new('RGB',(w*2+68,h+166),'#f7f7f3');d=ImageDraw.Draw(doc)
    label(d,24,16,pretty(k),27,navy,True)
    label(d,24,61,'01    Portable input',18,grey)
    label(d,w+44,61,'02    Repaired UV',18,teal,True)
    for x,p in [(24,old),(w+44,new)]:doc.paste(p,(x,94))
    label(d,24,h+108,'Same camera, Cycles  •  Base color + normal  •  Special glass and window shaders use proxy tints',17,navy)
    label(d,24,h+135,'Mean absolute RGB change  %.5f / 255     |     %d of %d pixels changed by >5 in any channel     |     Offline only'%
          (result['mean_abs'],result['pixels_greater_5'],result['image_pixels']),16,grey)
    dest.parent.mkdir(parents=True,exist_ok=True)
    doc.save(dest,lossless=True,method=5)
    return result
def glass_proof(k,f,ca,cb,dest):
    q=[np.load(d/k/(f+'.npz'))['uv'].astype('f8') for d in [ca,cb]]
    m=(q[0]!=q[1]).any((1,2))
    size=520;pad=22
    sheet=Image.new('RGB',(size*2+pad*3,size+158),'#f7f7f3');d=ImageDraw.Draw(sheet)
    label(d,pad,14,pretty(k)+'   /   Glass',24,navy,True)
    for i,uv in enumerate(q):
        x=pad+i*(size+pad)
        label(d,x,59,['Before','After'][i]+'    [0, 1]²',17,[grey,teal][i],True)
        layer=Image.new('RGB',(size*2,size*2),'#18323c');pen=ImageDraw.Draw(layer)
        for t in range(1,8):
            a=t*size//4
            pen.line((a,0,a,size*2),fill='#2c4850')
            pen.line((0,a,size*2,a),fill='#2c4850')
        for flag,tri in sorted(zip(m.tolist(),uv),key=lambda x:x[0]):
            xy=tri*[size*2,-size*2]+[0,size*2]
            pts=[tuple(v) for v in xy]
            if np.ptp(xy,axis=0).max()<4:
                a,b=xy.mean(0)
                pen.ellipse((a-2,b-2,a+2,b+2),fill=('#f3a76c','#6fe5c0')[i] if flag else '#92adbb')
            else:
                pen.polygon(pts,fill=('#e99c62','#69d8b5')[i] if flag else '#92adbb',outline='#2e5660')
        sheet.paste(layer.resize((size,size),Image.Resampling.LANCZOS),(x,90))
    label(d,pad,size+105,'Near layer   /   %d edited triangles of %d   /   Tiny charts enlarged to points for visibility'%(int(m.sum()),len(m)),16,navy)
    label(d,pad,size+129,'Blender reimport   /   Matched chart scale   /   Gray charts were unchanged',15,grey)
    dest.parent.mkdir(parents=True,exist_ok=True)
    sheet.save(dest,lossless=True,method=4)
def main(root,ca,original,oldgls,dest):
    rows=j(root/'index.json');gls=j(oldgls)
    summary=[];previous=j(original);sizes=j(root/'sizes.json')
    aggregate={}
    for k,r in rows.items():
        school,asset=k.split('/')
        record=j(root/'checked'/(k+'.json'))
        out=dest/school
        if record['samples']:
            record['charts']=j(root/'results'/(k+'.json'))
            record['cycles']=image_proof(k,root/'renders',out/'views'/(asset+'-cycles.webp'))
        for f,met in record['files'].items():
            if '_Gls' in f:
                rec=gls[k+'/'+f]
                met['original_glass']=rec
                if 'LOD' not in f:glass_proof(k,f,ca,root/'cache',out/'views'/(asset+'-glass.webp'))
        a=j(ca/k/'reopen.json');b=j(root/'cache'/k/'reopen.json')
        record['fbx']={n:{'original':a[n],'after':b[n]} for n in record['files']}
        record['package']={'original':previous[k],'after':sizes[k]}
        save(out/'measurements'/(asset+'.json'),record)
        files=list(record['files'].values())
        summary.append(dict(unit=k,changed_fbx=len(files),edited_triangles=sum(x['edited'] for x in files),
             original_bad_uv=sum(x['before'] for x in files),final_bad_uv=sum(x['after'] for x in files),
             original_uv_lt_1e_minus_12=sum(x['near_zero_before'] for x in files),final_uv_lt_1e_minus_12=sum(x['near_zero_after'] for x in files),
             actual_glass_areas_lte_1e_minus_9_before=sum(x.get('original_glass',{}).get('actual',{}).get('small',0) for x in files),
             actual_glass_pairs_before=sum(x.get('original_glass',{}).get('actual',{}).get('intersections',0) for x in files),
             actual_glass_pairs_after=sum(x.get('glass',{}).get('intersections',0) for x in files),
             bytes_before=previous[k]['bytes'],bytes_after=sizes[k]['bytes'],zip_before=previous[k]['zip_bytes'],zip_after=sizes[k]['zip_bytes'],
             zip_sha256=sizes[k]['zip_sha256'],editor='PENDING'))
    for school in ['Chicago','Columbia','Penn','all']:
        s=[x for x in summary if school=='all' or x['unit'].startswith(school+'/')]
        with (dest/(school+'.csv')).open('w',newline='') as f:
            w=csv.DictWriter(f,fieldnames=s[0],lineterminator='\n');w.writeheader();w.writerows(s)
        agg={k:sum(x[k] for x in s) for k in s[0] if isinstance(s[0][k],int)}
        agg['units']=len(s)
        agg['max_zip']=max(x['zip_after'] for x in s)
        aggregate[school]=agg
        print(school,agg)
    save(dest/'summary.json',aggregate)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
