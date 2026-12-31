import numpy as np,json,struct
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class Glb:
    def __init__(s,f):
        b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];s.j=json.loads(b[20:20+n]);o=20+n;m=struct.unpack('<I',b[o:o+4])[0];s.bin=b[o+8:o+8+m]
    def acc(s,i):
        a=s.j['accessors'][i];v=s.j['bufferViews'][a['bufferView']];c=NC[a['type']];d=np.dtype(CT[a['componentType']]);o=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride') or d.itemsize*c
        if st==d.itemsize*c: r=np.frombuffer(s.bin,d,a['count']*c,o).reshape(-1,c)
        else: r=np.stack([np.frombuffer(s.bin,d,c,o+k*st) for k in range(a['count'])])
        return r[:,0] if c==1 else r
    def img(s,i): v=s.j['bufferViews'][s.j['images'][i]['bufferView']];o=v.get('byteOffset',0);return s.bin[o:o+v['byteLength']]
    def mesh(s,name):
        m=[m for m in s.j['meshes'] if m['name']==name][0]['primitives'][0];r={k:s.acc(i) for k,i in m['attributes'].items()};r['F']=s.acc(m['indices']).astype(np.int64).reshape(-1,3);return r
    def joints(s):
        N=s.j['nodes'];sk=s.j['skins'][0]['joints'];P=np.zeros((len(N),3));par={c:i for i,x in enumerate(N) for c in x.get('children',[])}
        def w(i): return np.array(N[i].get('translation',[0,0,0]),float)+(w(par[i]) if i in par else 0)
        return [N[i]['name'] for i in sk],np.array([w(i) for i in sk])
def weld(P,F,eps=1e-5):
    k=np.round(P/eps).astype(np.int64);_,ix,inv=np.unique(k,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();f=inv[F];ok=(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2]);return ix,inv,f[ok],ok
