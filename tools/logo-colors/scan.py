# Looks at each firm's logo once: is its background transparent, white or a colour, and is it a light drawing that disappears on white?
#   curl -s https://lawdb.ai/firms_data.json -o firms.json && python3 -I scan.py firms.json scan.json     (needs aiohttp, numpy, pillow, cairosvg)
#   then: node scripts/build-logo-colors.mjs scan.json
# Run it again to fill in what failed: pictures already read are not fetched twice.
import json,asyncio,aiohttp,io,sys,ssl,os
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=60_000_000
done={}
def look(b,ct):
    if b.lstrip()[:200].lower().find(b'<svg')>=0 or 'svg' in ct:
        import cairosvg
        b=cairosvg.svg2png(bytestring=b,output_width=300,unsafe=False)
    im=Image.open(io.BytesIO(b)); im.seek(0) if getattr(im,'is_animated',False) else None
    W,H=im.size; im=im.convert('RGBA'); im.thumbnail((300,300)); a=np.asarray(im).astype(int); h,w=a.shape[:2]
    e=np.concatenate([a[0],a[-1],a[:,0],a[:,-1]]); op=e[e[:,3]>200]
    r={'w':W,'h':H,'edgeOpaque':round(len(op)/len(e),3)}
    ink=a[a[...,3]>128]
    if len(ink)==0: return {**r,'kind':'empty'}
    if len(op)/len(e)<.6:
        k=ink[:,:3]; lum=k@np.array([.299,.587,.114]); sat=k.max(1)-k.min(1)
        # the share of the drawing that is lost on white, and on charcoal
        return {**r,'kind':'clear','lost':[round(float(((lum>205)&(sat<60)|(lum>235)).mean()),3),round(float(((lum<85)&(sat<90)).mean()),3)]}
    m=np.median(op[:,:3],axis=0); same=float((np.abs(op[:,:3]-m).max(axis=1)<18).mean())
    return {**r,'kind':'solid' if same>.85 else 'photo','c':'#%02x%02x%02x'%tuple(int(x) for x in m),'same':round(same,2)}
H={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Accept':'image/avif,image/webp,image/png,image/svg+xml,image/*,*/*;q=0.8'}
async def one(s,sem,u):
    async with sem:
        try:
            async with s.get(u,timeout=aiohttp.ClientTimeout(total=14),max_redirects=5) as r:
                if r.status!=200: return u,{'err':r.status}
                b=await r.read()
                return u,await asyncio.to_thread(look,b,r.headers.get('content-type',''))
        except Exception as x: return u,{'err':type(x).__name__}
async def main():
    d=json.load(open(sys.argv[1])); d=d if isinstance(d,list) else d['firms']
    urls=sorted({(f.get('src') if (f.get('src') or '').startswith('http') else 'https://lawdb.ai/'+f['src'].lstrip('/')) for f in d if f.get('src')})
    if os.path.exists(sys.argv[2]): done.update({k:v for k,v in json.load(open(sys.argv[2])).items() if 'err' not in v})
    sem=asyncio.Semaphore(60); todo=[u for u in urls if u not in done]
    async with aiohttp.ClientSession(headers=H,trust_env=True,connector=aiohttp.TCPConnector(limit=60)) as s:
        n=0
        for c in asyncio.as_completed([one(s,sem,u) for u in todo]):
            u,v=await c; done[u]=v; n+=1
            if n%400==0: json.dump(done,open(sys.argv[2],'w')); print(n,len(todo),flush=True)
    json.dump(done,open(sys.argv[2],'w'))
    import collections; print('done',collections.Counter(v.get('kind') or 'err '+str(v['err']) for v in done.values()))
if __name__=='__main__': asyncio.run(main())
