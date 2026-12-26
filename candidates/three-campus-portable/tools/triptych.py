"""Place the original three Cycles frames on a single comparison sheet."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import sys
src=Path(sys.argv[1])
sheet=Image.new('RGB',(2140,680),'#152129')
draw=ImageDraw.Draw(sheet)
face=ImageFont.truetype('DejaVuSans.ttf',23)
title=ImageFont.truetype('DejaVuSans-Bold.ttf',29)
draw.text((14,12),'BAKER DINING    /    Roof detail     •     3 × 4 m each     •     Fixed orthographic view',font=title,fill='white')
for i,(f,caption) in enumerate([('mid','LOD1    Reference     /     6.80 m'),('old','LOD2    Original     /     5.80 m'),('corrected','LOD2    Revised     /     6.80 m')]):
    x=10+i*710
    sheet.paste(Image.open(src/(f+'.png')),(x,60))
    draw.text((x+8,634),caption,font=face,fill='#bce7cd' if i==2 else 'white')
sheet.save(sys.argv[2],quality=91)
