// 12-18 製作人：「熄燈之塔那片橫向雲，我不是說整片天空的雲都應該做成那種品質嗎？為什麼沒做？」
// 原因：天空球上的雲是把雜訊投影到一個平面（只有平面的濃淡），沒有「雲的厚度」——塔雲好看是因為它有立體的剖面：
// 平平的雲底、往上翻捲的雲頂輪廓、越往上越亮、頂緣一圈受光邊。這裡把同一套做法搬到整片天空：
//   地平線一圈擺 14 片弧形雲帶（半徑 2.6～4.2 km、雲底海拔 320～620 m），每片裡面是一團團分開的積雲（每 560 m 一格，
//   每格隨機有沒有雲、雲多高多寬），雲頂由三層雜訊翻捲，雲底平、略有起伏；
//   受光：越往上越亮＋雲頂坡面朝光更亮＋朝太陽那一側整片更亮（背光側偏冷灰藍）；頂緣暖白受光邊；
//   遠的雲帶往地平線色混一點，看起來更遠。雲帶整圈極慢地轉（約 40 分鐘一圈），雲形同時隨時間翻捲。
// 只用一張 128×128 亂數貼圖（和塔雲同一種做法），每片一個網格、一次繪製；不投影、不寫深度。
// 低畫質不放（用原本的天空球雲）。

const VS = `
varying vec2 p;
varying float side;
uniform vec3 sunDir;
void main(){
  p=uv*vec2(${'${W}'},${'${H}'});
  vec4 w=modelMatrix*vec4(position,1.);
  vec2 d=normalize(w.xz-cameraPosition.xz);
  side=-dot(d,normalize(sunDir.xz));   // 1＝背對太陽方向的雲（整片受光、亮白），-1＝太陽那一側的雲（逆光：雲身偏暗、頂緣亮邊）
  gl_Position=projectionMatrix*viewMatrix*w;
}`

const FS = `
uniform sampler2D noiseMap;
uniform float clock,seed,far,overcast;
uniform vec3 hz;
varying vec2 p;
varying float side;
float field(vec2 uv){return texture2D(noiseMap,uv/128.).r;}
float cloud(vec2 uv){
  mat2 rot=mat2(1.63,1.23,-1.23,1.63);
  float v=.50*field(uv);
  uv=rot*uv;v+=.27*field(uv);
  uv=rot*uv;v+=.15*field(uv);
  return v+.08*field(rot*uv);
}
float hash(float n){return fract(sin(n*12.9898+seed*78.233)*43758.5453);}
void main(){
  float t=clock*.012;
  // 一團團積雲：每 560 m 一格，看左右各一格，取最高的那團當雲頂包絡
  float cell=floor(p.x/560.);
  float env=0.;
  for(int k=-1;k<=1;k++){
    float c=cell+float(k);
    float has=step(.38,hash(c));
    float cx=(c+.3+.4*hash(c+7.1))*560.;
    float wid=260.+300.*hash(c+3.7);
    float hi=clamp(wid/520.,.55,1.)*(.62+.38*hash(c+5.3));   // 雲越窄越矮，避免遠看成尖塔
    float d=(p.x-cx)/wid;
    // 圓鼓鼓的積雲：半圓頂（不是尖峰）＋兩側各一顆小雲丘（花椰菜狀）
    float dome=pow(max(0.,1.-d*d),.55);   // 頂較平、肩較圓
    float side1=pow(max(0.,1.-pow((d+.62)/.55,2.)),.55)*.66,side2=pow(max(0.,1.-pow((d-.66)/.5,2.)),.55)*.58;
    env=max(env,has*hi*max(dome,max(side1,side2)));
  }
  // 雲帶兩端淡出
  env*=smoothstep(0.,.12,p.x/${'${W}'})*(1.-smoothstep(.88,1.,p.x/${'${W}'}));
  if(env<.002) discard;
  float edge=smoothstep(0.,.22,env);   // 12-18 雲帶兩端：雜訊翻捲跟著包絡一起收，透明度也一起淡出（原本 env<.02 直接丟掉，雲的側邊會被切成一條直線）
  vec2 q=p*vec2(.0027,.0042)+vec2(t+seed*3.1,seed*1.7);
  float coarse=cloud(q);
  vec2 detail=q*2.85+vec2(-t*1.6,coarse*.87);
  float mid=cloud(detail);
  float grain=cloud(detail*3.5+vec2(t,mid));
  float f=(coarse-.5)*.55+(mid-.5)*.32+(grain-.5)*.13;
  float top=env*(520.+f*240.)+((mid-.5)*110.+(grain-.5)*40.)*edge;   // 雜訊只讓雲頂翻捲，不再把雲頂拉成尖峰
  float bottom=26.+70.*f+18.*(grain-.5);
  float y=p.y;
  float a=smoothstep(bottom-24.,bottom+34.,y)*(1.-smoothstep(top-46.,top+26.,y));
  if(a<.004) discard;
  float slope=mid-cloud(detail+vec2(-.28,.51));
  float light=smoothstep(0.,1.,(y-bottom)/max(80.,top-bottom)*.85+slope*.7+f*.5);
  float facing=.5+.5*side;                        // 太陽那一側整片更亮
  vec3 shadow=mix(vec3(.50,.56,.70),vec3(.62,.67,.78),facing);
  vec3 sunlit=mix(vec3(.93,.95,.98),vec3(1.,.985,.94),facing);
  vec3 color=mix(shadow,sunlit,light);
  float rim=exp(-abs(top-y-16.)*.032)*(.45+.9*(1.-facing));   // 逆光的雲頂緣亮邊更明顯
  color+=.14*slope+.16*f+.18*rim*vec3(1.,.93,.80);
  // 遠的雲帶、雲底往地平線色混
  color=mix(color,hz,clamp(far*.55+(1.-smoothstep(bottom,bottom+200.,y))*.18,0.,.7));
  // 12-18 天氣：陰天雲帶轉灰、沒有逆光亮邊（overcast 0～1，dev/game/weather.mjs 寫入）
  color=mix(color,mix(vec3(.46,.5,.55),vec3(.66,.69,.72),light)-.06*rim,overcast);
  gl_FragColor=vec4(color,a*.97*edge);
}`

export function createCloudBanks(T, scene, { sunDir, horizon, quality, overcast = { value: 0 } }) {
  const data = new Uint8Array(128 * 128)
  let s = 24681
  for (let i = 0; i < data.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; data[i] = s >>> 24 }
  const noiseMap = new T.DataTexture(data, 128, 128, T.LuminanceFormat)
  noiseMap.magFilter = noiseMap.minFilter = T.LinearFilter
  noiseMap.wrapS = noiseMap.wrapT = T.RepeatWrapping
  noiseMap.needsUpdate = true
  const clock = { value: 0 }
  const root = new T.Group()
  root.name = '雲帶'
  const banks = []
  let r = 7
  const rnd = () => { r = (Math.imul(r, 16807) % 2147483647 + 2147483647) % 2147483647; return r / 2147483647 }
  // 額外雲帶延用同一亂數序列，保留前十四條的形狀與方位。
  function extend(count) {
    const N = 14
    for (let i = banks.length; i < count; i++) {
      const R = 2700 + rnd() * 1500, span = .42 + rnd() * .2, H = 1300, W = Math.round(R * span)
      const th0 = (i<N ? i/N : (i-N)*.618034+.035) * Math.PI * 2 + rnd() * .3
      const g = new T.CylinderGeometry(R, R, H, 24, 1, true, th0, span)
      const m = new T.ShaderMaterial({
        uniforms: { overcast, noiseMap: { value: noiseMap }, clock, seed: { value: rnd() * 10 }, far: { value: (R - 2700) / 1500 }, hz: { value: horizon }, sunDir: { value: sunDir } },
        vertexShader: VS.replace('${W}', W.toFixed(1)).replace('${H}', H.toFixed(1)),
        fragmentShader: FS.replaceAll('${W}', W.toFixed(1)),
        transparent: true, depthWrite: false, toneMapped: false, fog: false, side: T.BackSide,
      })
      const mesh = new T.Mesh(g, m)
      mesh.position.y = 380 + rnd() * 380 + H / 2
      mesh.renderOrder = -8
      mesh.frustumCulled = false
      root.add(mesh)
      banks.push(mesh)
    }
  }
  extend(14)
  scene.add(root)
  let active=14
  const t0 = performance.now()
  return {
    root,
    update(camera, q) {
      root.visible = q !== 'low'
      if (!root.visible) return
      const count=q==='extreme'?24:q==='ultra'?19:14
      if(count!==active){
        if(count>banks.length)extend(count)
        for(let i=14;i<banks.length;i++)banks[i].visible=i<count
        active=count
      }
      const t = (performance.now() - t0) / 1000
      clock.value = t
      root.position.set(camera.position.x, 0, camera.position.z)   // 雲帶跟著鏡頭（永遠在天邊）
      root.rotation.y = t * .0026
    },
  }
}
