# 把 combat.js（唯一來源）換進地圖 index.html 的 COMBAT BEGIN/END 之間；換完立刻檢查整段地圖程式語法，不過就還原
# 參數 extract＝反向（從地圖取回）
import sys,subprocess
import os
H=os.environ.get('MAP','/home/claude/map/v6/index.html');C='/home/claude/work/combat/combat.js'
s=open(H,encoding='utf-8').read();a=s.index('// ===== COMBAT BEGIN =====');b=s.index('// ===== COMBAT END =====')+len('// ===== COMBAT END =====')
if len(sys.argv)>1 and sys.argv[1]=='extract':open(C,'w',encoding='utf-8').write(s[a:b]+'\n');print('extracted');sys.exit()
c=open(C,encoding='utf-8').read().strip();n=s[:a]+c+s[b:]
i=n.rindex('<script>');j=n.index('</script>',i);open('/tmp/main_check.js','w',encoding='utf-8').write(n[i+8:j])
r=subprocess.run(['node','--check','/tmp/main_check.js'],capture_output=True,text=True)
if r.returncode!=0:print('SYNTAX FAIL, not injected\n'+r.stderr[:800]);sys.exit(1)
import os;open(H+'.tmp','w',encoding='utf-8').write(n);os.replace(H+'.tmp',H);print('injected',len(c),'syntax ok')   # 先寫暫存檔再換名：正在載入的頁面不會讀到寫一半的檔
