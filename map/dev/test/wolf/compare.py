"""F/G 同相位逐格驗收。"""
import base64, subprocess, sys, tempfile
from record import OUT, run, Path
import numpy as np

def render(p):
    head = sys.argv[1]=='head'
    if head:
        audit=p.evaluate("async()=> (await import('./ears.mjs')).audit(rig)")
        print(audit,flush=True)
        assert audit[0]["peak"]>0 and audit[1]["peak"]==0
        p.evaluate("async()=>{window.rig=await (await import('./rig.mjs')).wolf()}")
    path = 'wolf_head' if head else 'wolf_elbow'
    p.evaluate("""async head=>{
      window.comparison=await (await import('./compare.mjs')).compare(rig,head)
    }""",head)
    if not head:
        rows=np.array(p.evaluate('()=>Array.from({length:480},(_,i)=>[i/480,...comparison.angles(i/480)])'))
        np.savetxt(OUT/(path+'.csv'),rows,delimiter=',',fmt='%.6f',comments='',
                   header='phase,Meshy_L,Meshy_R,A_L,A_R,fixed_L,fixed_R')
        import matplotlib.pyplot as plt
        fig,axes=plt.subplots(2,1,figsize=(11,6),sharex=True,layout='constrained')
        for j,ax in enumerate(axes):
            for k,(name,color,style) in enumerate([('Meshy','#1c3748','-'),('A','#de6648','-'),('Fixed','#00bca3','--')]):
                ax.plot(rows[:,0]*100,rows[:,j+1+2*k],style,label=name,color=color,lw=2)
            ax.set_ylabel(('Left','Right')[j]+' elbow (deg)')
            ax.grid(alpha=.2)
            ax.legend(loc='lower left',ncols=3)
        axes[1].set_xlabel('Run cycle (%)')
        fig.savefig(OUT/(path+'.png'),dpi=140)
        for k in [3,5]:
            delta=np.abs(rows[:,1:3]-rows[:,k:k+2])
            print('peak',delta.max(0),'mean',delta.mean(0),flush=True)
        assert delta.max()<.01
    p.evaluate('()=>{window.frame=comparison.draw()}')
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(139):
            data=base64.b64decode(p.evaluate('i=>frame(i)',i))
            (Path(tmp)/f'{i:03}.jpg').write_bytes(data)
            if i%30==0: print(i,flush=True)
        subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','2','-framerate','60','-i',tmp+'/%03d.jpg',
            '-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/(path+'.mp4'))],check=True)
run(render)
