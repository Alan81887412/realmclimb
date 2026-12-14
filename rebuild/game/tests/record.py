"""從 game 目錄執行。靜態伺服器同瀏覽器測試。"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64, subprocess, sys, shutil
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    for name in sys.argv[1:] or ['moves','wolf','boar']:
        folder=Path('work')/name
        folder.mkdir(exist_ok=True,parents=True)
        page=browser.new_page()
        page.on('pageerror',lambda e:print(e.stack,flush=True))
        page.goto('http://localhost:3000/rebuild/game/tests/replay.html?'+name+'#capture')
        page.wait_for_function('typeof window.frame==="function"')
        dead=0
        for i in range(120 if name=='moves' else 200):
            hp,enemy,data=page.evaluate('frame()')
            if i%20==0: print(name,i,hp,enemy,flush=True)
            (folder/f'{i:03}.jpg').write_bytes(base64.b64decode(data.split(',')[1]))
            if enemy==0: dead+=1
            if dead>=25 and i>=100:break
        if name!='moves': assert enemy==0
        audio = folder/'audio.raw'
        audio.write_bytes(base64.b64decode(page.evaluate('track()')))
        page.close()
        label = "drawtext=fontcolor=white:fontsize=16:x=715:y=10:text="
        video = (f'[0:v]trim=end_frame={i+1},split=2[a][b];'
                 f'[a]{label}1x[normal];[b]setpts=2*PTS,{label}0.5x[slow];'
                 '[normal][slow]concat=n=2:v=1:a=0[out]')
        subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','20',
                        '-i',str(folder/'%03d.jpg'),'-f','s16le','-ar','24000','-i',str(audio),
                        '-filter_complex',video,'-map','[out]','-map','1:a','-c:a','aac',
                        '-pix_fmt','yuv420p','-c:v','libx264','-crf','18',
                        '-movflags','+faststart',f'tests/{name}.mp4'],check=True)
