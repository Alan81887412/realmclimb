import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const src=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const part=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)))
const code=part('const CL=(x,a,b)', 'function inPoly(')+src.match(/function inPoly\(.*$/m)[0]+
  '\n'+part('const RIV=[','const LAMPS=')+part('const tf=s=>','// ===================== 網格')
// 保留同一份幾何與潮位計算，只把候選清單換回原本的所有河流。
const full=part('function waterAt(', '// ===================== 網格')
 .replace('function waterAt(', 'function reference(').replace(/const rivers=.*/, 'const rivers=RIV')
const {RIV,check}=new Function('L','assert',code+full+`
 return {RIV,check(x,y,t){
  tide=t
  const got=waterAt(x,y),expected=reference(x,y)
  if(got!==expected)assert.equal(got,expected,[x,y,t].join(','))
 }}
`)((a,b,t)=>a+(b-a)*t,assert)

test('野鹿逃跑與回巢水深查詢與全河比對相同，含潮位、轉彎、格界及岸邊',()=>{
 assert.ok(RIV.length)
 for(const t of ['low','mid','high']){
  for(let x=0;x<=1200;x+=16)for(let y=0;y<=1104;y+=16)check(x,y,t)
  for(const {P} of RIV)for(let j=1;j<P.length;j++){
   const a=P[j-1],b=P[j],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
   for(let k=0;k<=32;k++)for(const side of [-1,1])for(const e of [-.001,0,.001]){
    const u=k/32,r=side*((a[3]+(b[3]-a[3])*u)/2+1.5+e)
    check(a[0]+dx*u+dy*r/len,a[1]+dy*u-dx*r/len,t)
   }
  }
 }
})
