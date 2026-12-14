import sys, os, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
os.chdir('/home/claude')
F='/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc'
def font(s): return ImageFont.truetype(F, s, index=2)  # TC
BG=(214,216,222)
def front(p, cell=0):
    a=Image.open(p).convert('RGB'); W,H=a.size
    r,c=divmod(cell,2); a=a.crop((c*W//2,r*H//2,(c+1)*W//2,(r+1)*H//2))
    x=np.asarray(a).astype(int); bg=np.median(x[:5].reshape(-1,3),0)
    m=ndimage.binary_opening(np.abs(x-bg).sum(2)>40,iterations=2)
    ys,xs=np.where(m); pad=14
    return a.crop((max(xs.min()-pad,0),max(ys.min()-pad,0),min(xs.max()+pad,a.width),min(ys.max()+pad,a.height)))
def fit(im, w, h):
    bg=tuple(int(v) for v in np.median(np.asarray(im)[:4].reshape(-1,3),0))
    s=min(w/im.width, h/im.height); im=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    t=Image.new('RGB',(w,h),bg); t.paste(im,((w-im.width)//2,(h-im.height)//2)); return t
def paths(code):
    new=[f for f in glob.glob(f'approved_art/*/{code}_*2x2.png')][0]
    old=glob.glob(f'gptref/重繪_{code}/舊版/{code}_黏土版_2x2.png')[0]
    name=os.path.basename(new)[len(code)+1:-8]
    return old,new,name

# sheet 1: before/after
pairs=['W3','A21C','A09','A10','W4','A18P']
tw,th=420,420; pw=tw*2+30; ph=th+90; cols=2
S=Image.new('RGB',(cols*pw+40*(cols+1), 130+3*(ph+30)),(236,237,240)); d=ImageDraw.Draw(S)
d.text((40,30),'登界 美術重繪：舊版（黏土質感）→ 新版（手雕風化質感）',font=font(42),fill=(40,40,48))
for i,c in enumerate(pairs):
    old,new,name=paths(c); r,k=divmod(i,cols)
    x0=40+k*(pw+40); y0=130+r*(ph+30)
    d.rounded_rectangle((x0-10,y0-10,x0+pw+10,y0+ph),18,fill=(250,250,252))
    d.text((x0,y0),f'{c} {name}',font=font(30),fill=(30,30,36))
    S.paste(fit(front(old),tw,th),(x0,y0+50)); S.paste(fit(front(new),tw,th),(x0+tw+30,y0+50))
    d.text((x0+8,y0+56),'舊',font=font(26),fill=(120,120,130)); d.text((x0+tw+38,y0+56),'新',font=font(26),fill=(180,90,30))
S.save('approved_art/重繪展示_前後對照.png')

# sheet 2: overview of all redrawn
codes=['W1','W2','W3','W4','A07','A08','A09','A10','A13','A14','A15','A16','A17','A18','A18P','A21A','A21B','A21C','A23','A36','P4']
tw,th=300,300; cols=7; rows=(len(codes)+cols-1)//cols
S=Image.new('RGB',(40+cols*(tw+20)+20, 130+rows*(th+70)),(236,237,240)); d=ImageDraw.Draw(S)
d.text((40,30),f'登界 已重繪美術總覽（{len(codes)} / 65，正面）',font=font(42),fill=(40,40,48))
for i,c in enumerate(codes):
    old,new,name=paths(c); r,k=divmod(i,cols); x0=40+k*(tw+20); y0=130+r*(th+70)
    S.paste(fit(front(new),tw,th),(x0,y0)); d.text((x0,y0+th+8),f'{c} {name}',font=font(24),fill=(40,40,48))
S.save('approved_art/重繪展示_總覽.png')

# sheet 3: one full four-view, W3 new vs old side by side
old,new,name=paths(sys.argv[1] if len(sys.argv)>1 else 'A09')
o=Image.open(old).convert('RGB').resize((900,900)); n=Image.open(new).convert('RGB').resize((900,900))
S=Image.new('RGB',(1880,1010),(236,237,240)); d=ImageDraw.Draw(S)
S.paste(o,(30,90)); S.paste(n,(950,90))
d.text((30,25),f'舊版四面圖',font=font(38),fill=(120,120,130)); d.text((950,25),f'新版四面圖　{name}',font=font(38),fill=(180,90,30))
S.save('approved_art/重繪展示_四面對照.png')
print('ok')
