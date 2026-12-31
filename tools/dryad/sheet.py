import sys
from PIL import Image,ImageDraw
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);f=sys.argv[4:];r=(len(f)+cols-1)//cols;im=Image.new('RGB',(cols*w,r*w),'#333')
for i,p in enumerate(f):
    q=Image.open(p).convert('RGBA');b=Image.new('RGBA',q.size,(58,62,70,255));b.alpha_composite(q);b=b.convert('RGB').resize((w,w),Image.LANCZOS);im.paste(b,(i%cols*w,i//cols*w));ImageDraw.Draw(im).text((i%cols*w+6,i//cols*w+4),p,fill='#fff')
im.save(out,quality=90)
