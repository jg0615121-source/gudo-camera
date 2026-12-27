# ONNX → Core ML (mlprogram). 쓰는 연산이 몇 개 안 되어 MIL로 직접 옮긴다
import sys, numpy as np, onnx, coremltools as ct
from onnx import helper, numpy_helper
from coremltools.converters.mil import Builder as mb
from coremltools.converters.mil.mil import types, get_new_symbol, Function, Program
SRC='/home/claude/ios/repo/App/Resources/Models/'

def build(name, shape, outs=None, rename=None):
    g=onnx.load(SRC+name+'.onnx').graph; const={t.name:numpy_helper.to_array(t) for t in g.initializer}; inp=g.input[0].name
    @mb.program(input_specs=[mb.TensorSpec(shape=shape)], opset_version=ct.target.iOS17)
    def prog(x):
        V={inp:x, '':None}; V.update(const); isc=lambda v: isinstance(v,(np.ndarray,np.generic))
        def f(v): # 상수면 float32로
            return v.astype(np.float32) if isc(v) and v.dtype in (np.float16,np.float64) else v
        for n in g.node:
            a={k.name:helper.get_attribute_value(k) for k in n.attribute}; i=[V[k] for k in n.input]; t=n.op_type
            if t=='Constant': r=numpy_helper.to_array(a['value'])
            elif t=='Cast': r=i[0].astype({1:np.float32,7:np.int64,10:np.float16}[a['to']]) if isc(i[0]) else i[0]; r=f(r) if isc(r) else r
            elif t=='Identity': r=i[0]
            elif t=='Shape': r=np.array(i[0].shape,dtype=np.int64)
            elif t=='Gather' and isc(i[0]): r=np.take(i[0],i[1],axis=a.get('axis',0))
            elif t=='Unsqueeze' and isc(i[0]):
                r=np.asarray(i[0]); ax=a.get('axes') or list(i[1]); 
                for k in ax: r=np.expand_dims(r,k)
            elif t=='Concat' and all(isc(v) for v in i): r=np.concatenate([np.atleast_1d(v) for v in i],axis=a['axis'])
            elif t=='Slice' and isc(i[0]):
                s=[slice(None)]*i[0].ndim; ax=i[3] if len(i)>3 and i[3] is not None else range(len(i[1])); st=i[4] if len(i)>4 else [1]*len(i[1])
                for b,e,k,q in zip(i[1],i[2],ax,st): s[int(k)]=slice(int(b),int(e),int(q))
                r=i[0][tuple(s)]
            elif t=='Conv':
                p=a.get('pads',[0,0,0,0]); kw=dict(x=i[0],weight=f(i[1]),strides=a.get('strides',[1,1]),dilations=a.get('dilations',[1,1]),groups=a.get('group',1),pad_type='custom',pad=[p[0],p[2],p[1],p[3]])
                if len(i)>2 and i[2] is not None: kw['bias']=f(i[2])
                r=mb.conv(**kw)
            elif t=='MaxPool': p=a['pads']; r=mb.max_pool(x=i[0],kernel_sizes=a['kernel_shape'],strides=a['strides'],pad_type='custom',pad=[p[0],p[2],p[1],p[3]],ceil_mode=False) # 크기가 딱 떨어져 올림이 필요 없다
            elif t=='Relu': r=mb.relu(x=i[0])
            elif t=='Sigmoid': r=mb.sigmoid(x=i[0])
            elif t=='Clip': r=mb.clip(x=i[0],alpha=float(f(i[1])),beta=float(f(i[2])))
            elif t in('Add','Mul'): r=(mb.add if t=='Add' else mb.mul)(x=f(i[0]),y=f(i[1]))
            elif t=='Concat': r=mb.concat(values=i,axis=a['axis'])
            elif t=='Slice':
                nd=len(i[0].shape); b=[0]*nd; e=[0]*nd; s=[1]*nd; bm=[True]*nd; em=[True]*nd
                for B,E,k,q in zip(i[1],i[2],i[3],i[4]): k=int(k); b[k]=int(B); s[k]=int(q); bm[k]=False; em[k]=int(E)>1e6; e[k]=0 if em[k] else int(E)
                r=mb.slice_by_index(x=i[0],begin=b,end=e,stride=s,begin_mask=bm,end_mask=em)
            elif t=='Transpose': r=mb.transpose(x=i[0],perm=a['perm'])
            elif t=='Reshape': r=mb.reshape(x=i[0],shape=[int(v) if v!=0 else int(i[0].shape[k]) for k,v in enumerate(i[1])])
            elif t=='Resize':
                h,w=i[0].shape[2:]; 
                if len(i)>3 and i[3] is not None: H,W=[int(v) for v in i[3][2:]]; sh,sw=H/h,W/w
                else: sh,sw=float(i[2][2]),float(i[2][3])
                if a['mode']==b'nearest': r=mb.upsample_nearest_neighbor(x=i[0],scale_factor_height=float(sh),scale_factor_width=float(sw))
                else: r=mb.upsample_bilinear(x=i[0],scale_factor_height=float(sh),scale_factor_width=float(sw),align_corners=a['coordinate_transformation_mode']==b'align_corners')
            else: raise Exception(t)
            V[n.output[0]]=r
        o=[V[k] for k in (outs or [q.name for q in g.output])]; o=[mb.identity(x=v,name=(rename or {}).get(k,k)) for v,k in zip(o,outs or [q.name for q in g.output])]
        return o[0] if len(o)==1 else tuple(o)
    return prog

def save(name, shape, out, **kw):
    m=ct.convert(build(name,shape,**kw),source='milinternal',convert_to='mlprogram',compute_precision=ct.precision.FLOAT16,minimum_deployment_target=ct.target.iOS17,skip_model_load=True); m.save(out); s=m.get_spec().description
    print(out,[ (i.name,list(i.type.multiArrayType.shape)) for i in s.input],[(i.name,list(i.type.multiArrayType.shape)) for i in s.output][:4]); return m
if __name__=='__main__':
    import shutil,os; D='/home/claude/coreml/out/'; shutil.rmtree(D,ignore_errors=True); os.makedirs(D)
    save('detect',(1,3,640,640),D+'detect.mlpackage'); save('rank',(385,16,9,9),D+'rank.mlpackage'); save('salient',(1,3,256,256),D+'salient.mlpackage',outs=['1959'],rename={'1959':'mask'}); save('face',(1,3,640,640),D+'face.mlpackage')
    for h,w in [(352,256),(256,256),(320,256),(448,256),(256,352),(256,320),(256,448)]: save('view',(1,3,h,w),D+f'view_{h}x{w}.mlpackage')
