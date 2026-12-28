# Looks at each firm's cover picture: is it a photo, or a flat graphic (a logo on one colour) that must be shown whole?
#   python3 tools/logo-colors/scan_covers.py firms.json covers-scan.json     (firms.json as for scan.py; the cover addresses are read from the firms' pages)
import json,asyncio,aiohttp,re,html,os,time,sys,io
import numpy as np
from PIL import Image
from scan import look, H
OUT=sys.argv[2]
d=json.load(open(sys.argv[1])); d=d if isinstance(d,list) else d['firms']
pat=re.compile(r'<div class="li-cover[^>]*><img src="([^"]+)"')
async def page(s,sem,slug,out):
    async with sem:
        for k in range(2):
            try:
                async with s.get('https://lawdb.ai/'+slug,timeout=aiohttp.ClientTimeout(total=20)) as r:
                    m=pat.search(await r.text()); out[slug]=html.unescape(m[1]) if m else ''; return
            except Exception: await asyncio.sleep(1)
def look2(b,ct):
    r=look(b,ct)
    if r['kind']=='empty': return r
    if b.lstrip()[:200].lower().find(b'<svg')>=0 or 'svg' in ct:
        import cairosvg; b=cairosvg.svg2png(bytestring=b,output_width=300,unsafe=False)
    im=Image.open(io.BytesIO(b)).convert('RGBA'); im.thumbnail((300,300)); a=np.asarray(im).astype(int); k=a[a[...,3]>128][:,:3]; l=k@np.array([.299,.587,.114]); s=k.max(1)-k.min(1)
    if r['kind']=='clear': r['lost']=[round(float(((l>205)&(s<60)|(l>235)).mean()),3),round(float(((l<85)&(s<90)).mean()),3)]
    else:
        op=a.reshape(-1,4)[:,:3]; m=np.array([int(r['c'][i:i+2],16) for i in (1,3,5)]); r['flat']=round(float((np.abs(op-m).max(axis=1)<18).mean()),3)
    return r
async def pic(s,sem,u,res):
    async with sem:
        try:
            async with s.get(u,timeout=aiohttp.ClientTimeout(total=20),max_redirects=5) as r:
                res[u]=await asyncio.to_thread(look2,await r.read(),r.headers.get('content-type','')) if r.status==200 else {'err':r.status}
        except Exception as x: res[u]={'err':type(x).__name__}
async def main():
    t=time.time(); out=json.load(open(OUT+'.pages')) if os.path.exists(OUT+'.pages') else {}
    async with aiohttp.ClientSession(headers=H,trust_env=True,connector=aiohttp.TCPConnector(limit=40)) as s:
        await asyncio.gather(*[page(s,A,f['slug'],out) for A in [asyncio.Semaphore(16)] for f in d if f['slug'] not in out]); json.dump(out,open(OUT+'.pages','w')); print('pages',len(out),round(time.time()-t),flush=True)
        res={k:v for k,v in (json.load(open(OUT)) if os.path.exists(OUT) else {}).items() if 'err' not in v}
        urls=sorted({(u if u.startswith('http') else 'https://lawdb.ai/'+u.lstrip('/')) for u in out.values() if u}-set(res)); B=asyncio.Semaphore(30)
        for i in range(0,len(urls),400):
            await asyncio.gather(*[pic(s,B,u,res) for u in urls[i:i+400]]); json.dump(res,open(OUT,'w')); print(i,round(time.time()-t),flush=True)
    import collections; print('done',collections.Counter(v.get('kind') or 'err '+str(v['err']) for v in res.values()))
asyncio.run(main())
