"""Build bilingual comparison plates directly from paired Cycles frames and measurements."""
import sys,json,re
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
import numpy as np
@lru_cache(None)
def font(n,b=False):
    return ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+('Bold' if b else 'Regular')+'.ttc',n,index=2)
def write(draw,xy,text,n=18,color='#142d37',b=False):
    draw.text(xy,text,font=font(n,b),fill=color,anchor='lt')
def j(f):return json.loads(f.read_text())
def spaced(k):return re.sub('(?<=[a-z])(?=[A-Z])',' ',k.split('/')[-1])
def compose(k,view,imgs,dest,caption,subtitle,width=540,tag='day'):
    bg='#f0f4f4';col='#087465';dark='#142d37'
    labels={'old':'原版','new':'修订','ref':'参考版'}
    frames=view['frames']
    n=len(frames);count=n if n<=3 else 2
    gap=14;rim=22;title=86;foot=87
    h=round(width*.80);slot=42+h
    sx=rim*2+count*width+(count-1)*gap
    sy=title+slot*((n+count-1)//count)+foot
    sheet=Image.new('RGB',(sx,sy),bg);draw=ImageDraw.Draw(sheet)
    draw.rectangle((0,0,sx,title-3),fill=dark)
    write(draw,(rim,16),spaced(k),28,'white',True)
    name={'Chicago':'芝加哥大学','Columbia':'哥伦比亚大学','Penn':'宾夕法尼亚大学'}[k.split('/')[0]]
    write(draw,(rim,56),name+'    /    '+subtitle,16,'#b7d6d7')
    write(draw,(sx-207,22),'BLENDER    /    CYCLES',16,'#b7d6d7',True)
    for i,frame in enumerate(frames):
        a=imgs/k/tag/(frame+'.png')
        im=Image.open(a).convert('RGB')
        assert im.width>=width and abs(im.height/im.width-.8)<.003
        im=im.resize((width,h),Image.Resampling.LANCZOS)
        x=rim+(i%count)*(width+gap);y=title+(i//count)*slot
        level=int(frame[-1])
        label=labels[frame[:-1]]+'  ·  '+['近档','中档','远档'][level]+'    LOD '+str(level)
        write(draw,(x,y+11),label,18,col if frame.startswith('new') else dark,True)
        sheet.paste(im,(x,y+36))
    write(draw,(rim,sy-foot+12),caption,18,col,True)
    write(draw,(rim,sy-foot+47),'同机位、同光照的离线读回。特殊着色器用固定颜色标识。游戏中的昼夜、反射和切换距离待验。',16,'#38545d')
    dest.parent.mkdir(parents=True,exist_ok=True)
    sheet.save(dest,quality=92,method=5)
def ref_images(root,old,out):
    for k,views in j(root/'proof.json').items():
        for tag,view in views.items():
            a,b=[j(f/(k+'.json'))['roof'][1] for f in (old,root/'outer')]
            if a!=b:
                cap='中远档屋面高度差超过 1 米的共同投影区   %.2f → %.2f 平方米。'%(a['delta_gt_1m_m2'],b['delta_gt_1m_m2'])
            elif k.endswith(('HamiltonHall','QuadBaird')):
                cap='检查远档底色和法线的采样。高光与窗面仍需在编辑器复核。'
            else:cap='修复与几何朝向相反的角法线。局部数值见同目录读回结果。'
            compose(k,view,root/'renders',out/(k+'.webp'),cap,'材质与屋面复核',540,tag)
if __name__=='__main__':ref_images(*map(Path,sys.argv[1:]))
