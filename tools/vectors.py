# 맥에서 Core ML 결과가 원래 모델과 같은지 볼 시험값
import numpy as np, onnxruntime as ort, json
S='/home/claude/ios/repo/App/Resources/Models/'
def img(h,w):
    y,x=np.mgrid[0:h,0:w].astype(np.float64); return np.stack([0.45+0.25*np.sin(0.05*x*(c+1)+0.3)*np.cos(0.033*y+c)+0.2*((np.floor(x/40)+np.floor(y/56))%2) for c in range(3)])[None].astype(np.float32)
T={}
def go(name,file,x,keep=400):
    s=ort.InferenceSession(S+file+'.onnx',providers=['CPUExecutionProvider']); n=[o.name for o in s.get_outputs()]; r=s.run(None,{s.get_inputs()[0].name:x})
    for k,v in zip(n,r):
        if file=='salient': 
            if k!='1959': continue
            k='mask'
        f=v.reshape(-1).astype(np.float64); st=max(1,f.size//keep); T.setdefault(name,{})[k]={'step':st,'n':int(f.size),'v':[round(float(q),5) for q in f[::st]]}
    print(name,{k:(v['n'],round(min(v['v']),3),round(max(v['v']),3)) for k,v in T[name].items()})
go('detect','detect',img(640,640)*255); go('face','face',img(640,640)*255); y,x=np.mgrid[0:256,0:256].astype(np.float64); d=np.hypot(x-140,(y-120)*1.3); q=np.stack([np.where(d<62,-1.4+0.25*c+0.2*np.sin(x*0.2),1.3-0.15*c+y*0.002) for c in range(3)])[None].astype(np.float32); go('salient','salient',q); go('rank','rank',(np.sin(np.arange(385*16*81)*0.37).reshape(385,16,9,9)*1.2).astype(np.float32))
for h,w in [(352,256),(256,256),(320,256),(448,256),(256,352),(256,320),(256,448)]: go(f'view_{h}x{w}','view',(img(h,w)-0.45)/0.225)
json.dump(T,open('vectors.json','w')); 
