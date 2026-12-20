# 1h candles from Binance's public archive (no API weight), daily candles from the API
import io,json,sys,time,zipfile,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor
out=sys.argv[1]
C=[c+'USDT' for c in 'BTC ETH SOL XRP BNB DOGE ADA LINK AVAX LTC DOT BCH'.split()]
M=[f'{y}-{m:02}' for y in range(2022,2027) for m in range(1,13) if '2022-12'<=f'{y}-{m:02}'<='2026-11']
def ay(a):
    s,m=a
    for k in range(4):
        try:
            d=urllib.request.urlopen(f'https://data.binance.vision/data/futures/um/monthly/klines/{s}/1h/{s}-1h-{m}.zip',timeout=40).read(); break
        except urllib.error.HTTPError as e:
            if e.code==404: return a,None
            time.sleep(1+k)
        except Exception: time.sleep(1+k)
    else: return a,'HATA'
    z=zipfile.ZipFile(io.BytesIO(d)); r=[]
    for L in z.read(z.namelist()[0]).decode().splitlines():
        p=L.split(',')
        if p[0].isdigit():
            t=int(p[0]); r.append([t//1000 if t<1e14 else t//10**6,*map(float,p[1:6])])
    return a,r
with ThreadPoolExecutor(8) as ex: R=dict(ex.map(ay,[(s,m) for s in C for m in M]))
for s in C:
    miss=[m for m in M if not isinstance(R[s,m],list)]
    b=sorted({x[0]:x for m in M if isinstance(R[s,m],list) for x in R[s,m]}.values())
    g=[]; st=1577836800000
    while True:
        with urllib.request.urlopen(f'https://fapi.binance.com/fapi/v1/klines?symbol={s}&interval=1d&limit=1500&startTime={st}',timeout=30) as r: u=int(r.headers.get('x-mbx-used-weight-1m') or 0); k=json.load(r)
        g+=[[x[0]//1000,*map(float,x[1:6])] for x in k if x[6]<time.time()*1000]
        time.sleep(61-time.time()%60 if u>1400 else .3)
        if len(k)<1500: break
        st=k[-1][0]+1
    json.dump({'h':b,'g':g},open(f'{out}/{s}.json','w'))
    gap=sum(b[i][0]-b[i-1][0]!=3600 for i in range(1,len(b))) if b else None
    print(s,len(b),'saatlik, bosluk',gap,'| gunluk',len(g),time.strftime('%Y-%m-%d',time.gmtime(g[0][0])),'| eksik ay',miss[:6],len(miss),flush=True)
