"""Extract supplied transparent sheets; keep the main connected silhouette, discarding sheet noise.
Usage: python3 scripts/extractCandyAssets.py BODY_SHEET ACCESSORY_SHEET
Pillow is required. Outputs normalized source layers, body masks, and tinted body sprites.
"""
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

OUT = Path(__file__).resolve().parents[1] / 'public/assets/customization'
# Face feature masks protect eyes (including white highlights) and mouth exactly.
FEATURES = {
 'cloud': [(162,137,10,13),(197,135,7,12),(184,153,11,10)],
 'swirl': [(162,145,10,13),(195,143,7,12),(184,159,10,10)],
 'star': [(155,139,10,13),(189,137,7,12),(177,155,10,10)],
 'bear': [(163,139,10,13),(197,136,7,12),(185,153,10,10)],
 'heart': [(157,139,10,13),(192,137,7,12),(180,154,10,10)],
 'tuft': [(157,147,10,13),(188,145,7,12),(178,161,10,10)],
}
STICKS = {
 'cloud': [(41,48),(75,91)], 'swirl': [(49,60),(80,102)],
 'star': [(40,50),(74,92)], 'bear': [(41,50),(73,92)],
 'heart': [(42,51),(72,90)], 'tuft': [(52,66),(82,108)],
}
COLORS = {'cream': (255, 239, 218), 'pink': (255, 157, 197), 'mint': (154, 231, 186),
          'mango': (255, 211, 104), 'lilac': (204, 173, 247), 'blue': (152, 211, 248)}

def clean(tile):
    alpha = tile.getchannel('A')
    w,h=tile.size
    data=list(alpha.getdata()); seen=bytearray(w*h); groups=[]
    for i,a in enumerate(data):
        if a<90 or seen[i]: continue
        seen[i]=1; todo=deque([i]); group=[]
        while todo:
            j=todo.popleft(); group.append(j); x=j%w
            for k in (j-w,j+w,j-1 if x else -1,j+1 if x<w-1 else -1):
                if 0<=k<w*h and not seen[k] and data[k]>=90:
                    seen[k]=1;todo.append(k)
        groups.append(group)
    main=max(groups,key=len)
    # Retain antialiased edge pixels within two pixels of the main component.
    keep=Image.new('L',(w,h)); pixels=keep.load()
    for j in main: pixels[j%w,j//w]=255
    from PIL import ImageFilter, ImageChops
    keep=keep.filter(ImageFilter.MaxFilter(5))
    tile.putalpha(ImageChops.multiply(alpha,keep))
    return tile.crop(tile.getbbox())

def save(im,name):
    im.save(OUT / f'{name}.webp', lossless=True)

OUT.mkdir(parents=True,exist_ok=True)
body_sheet=Image.open(sys.argv[1]).convert('RGBA')
for i,name in enumerate(['cloud','swirl','star','bear','heart','tuft']):
    tile=clean(body_sheet.crop(((i%3)*384,(i//3)*384,(i%3+1)*384,(i//3+1)*384)))
    tile.thumbnail((196,196),Image.Resampling.LANCZOS)
    body=Image.new('RGBA',(256,256));body.alpha_composite(tile,((256-tile.width)//2,240-tile.height))
    save(body,f'body-{name}')
    mask=Image.new('L',(256,256));mp=mask.load();bp=body.load()
    protected=Image.new('L',(256,256));ImageDraw.Draw(protected).line(STICKS[name],fill=255,width=13)
    # Segment each facial feature rather than protecting a whole cream ellipse:
    # otherwise recolored cotton retains a visibly untinted halo around the face.
    for cx,cy,rx,ry in FEATURES[name]:
        left,top,right,bottom=cx-rx-2,cy-ry-2,cx+rx+3,cy+ry+3
        feature=Image.new('L',(right-left,bottom-top));fp=feature.load()
        for fy in range(top,bottom):
            for fx in range(left,right):
                r,g,b,a=bp[fx,fy]
                if ((fx-cx)/rx)**2+((fy-cy)/ry)**2<=1 and a and (max(r,g,b)<160 or (r>g*1.35 and r>b*1.3)):
                    fp[fx-left,fy-top]=255
        # Fill enclosed highlights so white eye glints keep their original RGB.
        ImageDraw.floodfill(feature,(0,0),128)
        feature=feature.point(lambda v: 0 if v==128 else 255).filter(ImageFilter.MaxFilter(3))
        protected.paste(ImageChops.lighter(protected.crop((left,top,right,bottom)),feature),(left,top))
    for y in range(256):
        for x in range(256):
            r,g,b,a=bp[x,y]
            # Gold wooden stick protrudes above the left shoulder; brown/red facial
            # features have much higher saturation than the cream cotton fibers.
            saturation=(max(r,g,b)-min(r,g,b))/max(1,max(r,g,b))
            cotton=1
            if x>140 and 105<y<180:
                cotton=max(0,min(1,(0.43-saturation)/0.13))
            if protected.getpixel((x,y)): cotton=0
            if x<106 and y<123 and saturation>0.46 and r>g*1.12 and g>b*1.2: cotton=0
            mp[x,y]=round(a*cotton)
    mask.save(OUT/f'mask-{name}.png')
    for color,rgb in COLORS.items():
        tinted=body.copy();tp=tinted.load()
        for y in range(256):
            for x in range(256):
                r,g,b,a=bp[x,y];weight=mp[x,y]/max(1,a)
                if color=='cream':weight=0
                # Multiplication retains the original cotton shading and fiber texture.
                target=(min(255,r*rgb[0]/255),min(255,g*rgb[1]/239),min(255,b*rgb[2]/218))
                tp[x,y]=tuple(round(v+(t-v)*weight) for v,t in zip((r,g,b),target))+(a,)
        save(tinted,f'body-{name}-{color}')

sheet=Image.open(sys.argv[2]).convert('RGBA')
for i,name in enumerate(['non-la','turban','fan','lotus','scarf','bandana','drum','rice']):
    tile=clean(sheet.crop(((i%4)*384,(i//4)*384,(i%4+1)*384,(i//4+1)*384)))
    tile.thumbnail((256,256),Image.Resampling.LANCZOS)
    # Headwear and scarves are now fitted back/front Canvas illustrations.
    if name in ['fan','lotus','drum','rice']:
        save(tile,f'item-{name}')
