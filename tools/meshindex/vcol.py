"""Per material slot vertex colour stats of KCD2 meshes. usage: vcol.py <mesh path>..."""
import zipfile,struct,sys
from pathlib import Path
import os
D=Path(os.environ.get("KCD_DATA","E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"))
_idx=None
def index():
    global _idx
    if _idx is None:
        _idx={}
        for a in sorted(D.glob('*Objects*.pak'))+sorted(D.glob('*Characters*.pak')):
            z=zipfile.ZipFile(a)
            for n in z.namelist(): _idx[n.lower().replace('\\','/')]=(z,n)
    return _idx
def chunks(b):
    _,_,cnt,off=struct.unpack_from('<4sIII',b,0); out={}
    for i in range(cnt):
        k,v,cid,sz,o=struct.unpack_from('<HHIII',b,off+i*16); out[cid]=(k,v,o,sz)
    return out
def stats(path):
    """{slot: [c0,c1,c2,c3 averages, vertex count, share of vertices with c3<128]}"""
    ix=index(); p=path+'m' if path+'m' in ix else path
    if p not in ix: return None
    z,n=ix[p]; b=z.read(n)
    if b[:4]!=b'CrCh': return None
    ch=chunks(b); res={}
    for k,v,o,sz in [c for c in ch.values() if c[0]==0x1000]:
        m=struct.unpack_from('<24i',b,o); sub,vs=m[5],m[22]
        if vs not in ch or sub not in ch: continue
        vo=ch[vs][2]; fl,typ,cnt,es=struct.unpack_from('<4I',b,vo)
        if typ!=15 or es!=16: continue
        data=vo+24; so=ch[sub][2]; ns=struct.unpack_from('<I',b,so+4)[0]
        for j in range(ns):
            fi,ni,fv,nv,mat=struct.unpack_from('<5I',b,so+16+j*36)
            r=res.setdefault(mat,[0,0,0,0,0,0])
            for q in range(fv,fv+nv):
                c=b[data+q*16+8:data+q*16+12]
                for t in range(4): r[t]+=c[t]
                r[5]+=c[3]<128
            r[4]+=nv
    return {m:[round(x/r[4]) for x in r[:4]]+[r[4],round(r[5]/r[4],2)] for m,r in res.items() if r[4]}
if __name__=='__main__':
    for p in sys.argv[1:]: print(p, stats(p))
