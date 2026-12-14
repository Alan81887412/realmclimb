import sys
from PIL import Image
# sheet.py dir out.jpg start end n  （取正常速度段的 n 格，2 欄）
d,o,a,b,n=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5])
idx=[a+round(i*(b-a)/(n-1)) for i in range(n)]
ims=[Image.open(f'{d}/f{i:04d}.png') for i in idx]
w,h=ims[0].size; c=2; r=(n+1)//2
S=Image.new('RGB',(w*c,h*r),'white')
for k,im in enumerate(ims): S.paste(im,((k%c)*w,(k//c)*h))
S.resize((w*c//2,h*r//2)).save(o,quality=78)
