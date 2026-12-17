// 熄燈之塔。世界 +Y 通往 -Z，保留實際距離，讓前景、山脊和光縫自然產生視差。
// 模型色和雲都是顯示色，獨立於各畫質的 ACES、場景霧和陰影。
const stoneVS = `
varying vec2 tex;
varying vec3 pos, norm;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  pos=w.xyz;
  norm=normalize(mat3(modelMatrix)*normal);
  tex=uv;
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const stoneFS = `
varying vec2 tex;
varying vec3 pos,norm;
uniform sampler2D albedo;
uniform float lit;
uniform vec3 base,sky,sunDir;
float lamp(float h,float r,float n,float y,float radius){
  return step(n,lit)*(1.-smoothstep(.007,.013,abs(h-y)))*smoothstep(radius-.006,radius,r);
}
void main(){
  float h=(pos.y-base.y)/900.;
  if(pos.y>960.) discard;
  float r=length(pos.xz-base.xz)/900.;
  float l=dot(texture2D(albedo,tex).rgb,vec3(.3,.6,.1));
  float d=dot(normalize(norm),sunDir);
  vec3 c=mix(vec3(.105,.155,.245),vec3(.69,.765,.86),clamp(l*(.70+.55*d),0.,1.));
  // 遠山的藍霧在低處最濃，往上逐漸露出石材明暗。
  float haze=1.-smoothstep(.07,.86,h);
  float air=min(.60,.07+length(cameraPosition-base)*.000083+.33*haze);
  c=mix(c,mix(sky,vec3(.74,.86,1.),haze),air);
  #ifdef STYLE
    float upper=smoothstep(.18,.84,h);
    float flank=dot(normalize(norm),normalize(vec3(-.82,.24,.52)));
    float lip=smoothstep(.25,.98,flank)*(.28+.72*l);
    #if STYLE == 1
      vec3 tint=vec3(1.,.69,.30);
      c=mix(c,vec3(.19,.21,.36),upper*.52);
      c+=tint*lip*(.32+.15*upper);
    #elif STYLE == 2
      vec3 tint=vec3(1.,.46,.12);
      c=mix(c,vec3(.055,.10,.20),upper*.76);
      c+=vec3(.65,.81,1.)*lip*.24;
    #else
      vec3 tint=vec3(.39,.95,1.);
      c=mix(c,vec3(.12,.10,.34),upper*.66);
      c+=tint*lip*.32;
    #endif
    c+=tint*smoothstep(.68,.90,h)*(.32+.28*flank);
  #endif
  // 五段玻璃位於外廊。高度、徑向、深色遮罩一起篩掉塔心、簷口與石柱。
  float bulbs=lamp(h,r,1.,.178,.175)+lamp(h,r,2.,.308,.141)+lamp(h,r,3.,.535,.096)
             +lamp(h,r,4.,.699,.064)+lamp(h,r,5.,.86,.058);
  c=mix(c,vec3(1.,.79,.43),bulbs*(1.-smoothstep(.31,.62,l))*.79);
  // 山脊已遮住塔腳。自山脊附近起，用塔高的 18.5% 漸變，透出實際背景。
  gl_FragColor=vec4(c,smoothstep(.135,.32,h));
}`

// 以塔軸為中心的雲帶。每個視角都朝鏡頭，投影保持原尺寸，略向前拉以蓋過圓塔前緣。
const capVS = `
varying vec2 p;
void main(){
  vec3 center=modelMatrix[3].xyz;
  vec3 front=normalize(cameraPosition-center);
  vec3 right=normalize(vec3(front.z,0.,-front.x));
  vec3 w=center+right*position.x+vec3(0.,position.y,0.);
  p=position.xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(mix(w,cameraPosition,.13),1.);
}`
const capFS = `
uniform sampler2D noiseMap;
uniform float clock,lit;
varying vec2 p;
float noise(vec2 uv){return texture2D(noiseMap,uv/128.).r;}
float billow(vec2 uv){
  return .52*noise(uv)+.27*noise(uv*2.1)+.14*noise(uv*4.3)+.07*noise(uv*9.1);
}
void main(){
  // 海拔 900 m 是水平雲底。上下緣分別變化，避免沿著塔軸隆起。
  float x=abs(p.x);
  // 雲帶外側只剩中央的微光，略過空白區的雜訊取樣。
  if((p.y< -70. || p.y>175.) && x>260.) discard;
  float spread=1.-smoothstep(650.,1410.,x);
  vec2 uv=p*vec2(.005,.018)+vec2(clock*.018,0.);
  float f=billow(uv);
  float fine=billow(uv*3.1-vec2(clock*.04,0.));
  float bottom=-50.+(fine-.5)*12.;
  float top=bottom+spread*(115.+(f-.5)*94.+(fine-.5)*43.);
  float a=spread*smoothstep(bottom-14.,bottom+15.,p.y)
                *(1.-smoothstep(top-15.,top+28.,p.y));
  // 中央雲層須遮住近側圓簷，雲下仍保留微光。
  a=max(a,(1.-smoothstep(110.,220.,x))*smoothstep(-66.,-36.,p.y)*(1.-smoothstep(64.,93.,p.y)));
  float light=smoothstep(bottom-5.,top+12.,p.y+45.*(fine-.5)+34.*(f-.5));
  vec3 c=mix(vec3(.49,.60,.76),vec3(1.,.986,.95),light);
  c+=.15*(fine-.5)+.1*(f-.5);
  float line=abs(p.x);
  float shaft=exp(-line*.023)+.52*exp(-line*.13);
  float ray=shaft*smoothstep(-195.-lit*43.,-15.,p.y)*(1.-smoothstep(80.,240.,p.y));
  float glow=exp(-length(p*vec2(.009,.014)));
  c=mix(c,vec3(1.,.91,.72),min(.7,.45*glow+.19*ray));
  float veil=(1.-a)*min(.45,ray*.26+glow*.22);
  gl_FragColor=vec4((c*a+vec3(1.,.91,.69)*veil)/max(.001,a+veil),a+veil);
}`

// T101 試看版。共用原本的雲帶、噪聲貼圖和時間，不另開全螢幕後製。
const trialCloud = `
uniform sampler2D noiseMap;
uniform float clock,lit;
varying vec2 p;
float field(vec2 uv){
  return texture2D(noiseMap,uv/128.).r;
}
float cloud(vec2 uv){
  mat2 rot=mat2(1.63,1.23,-1.23,1.63);
  float v=.50*field(uv);
  uv=rot*uv;v+=.27*field(uv);
  uv=rot*uv;v+=.15*field(uv);
  return v+.08*field(rot*uv);
}
void main(){
  float x=abs(p.x);
  float y=p.y+50.; // 雲底海拔 900 m
  // 12-17 製作人：遠看塔有像摺痕的線條 → 原本 x>630 以外硬裁掉 y<-148、y>355，雲跨過裁切線時出現階梯狀邊界。改成兩個方向都平滑淡出。
  float keep=mix(1.,smoothstep(-230.,-148.,y)*(1.-smoothstep(355.,440.,y)),smoothstep(540.,720.,x));
  if(keep<.002) discard;
  float t=clock*.019;
  float bank=1.-smoothstep(600.,1400.,x);
  float edge=1.-smoothstep(1260.,1410.,x);
  float core=exp(-x*.0045);
  #if STYLE == 1
    const vec3 shadow=vec3(.39,.41,.56),sunlit=vec3(1.,.98,.88),fire=vec3(1.,.60,.22);
    const float thickness=198.;
  #elif STYLE == 2
    const vec3 shadow=vec3(.09,.15,.285),sunlit=vec3(.92,.96,1.),fire=vec3(1.,.41,.115);
    const float thickness=267.;
  #else
    const vec3 shadow=vec3(.23,.26,.54),sunlit=vec3(.88,1.,1.),fire=vec3(.40,.96,1.);
    const float thickness=163.;
  #endif
  // 風速不同的三層雲，沿入射光方向取樣估算受光面。
  vec2 q=p*vec2(.0042,.007)+vec2(t,1.7);
  float coarse=cloud(q);
  vec2 detail=q*2.85+vec2(-t*1.75,coarse*.87);
  float mid=cloud(detail);
  float grain=cloud(detail*3.5+vec2(t,mid));
  float f=(coarse-.5)*.55+(mid-.5)*.32+(grain-.5)*.13;
  float top=(thickness+f*345.+(field(q*.63)-.5)*90.)*bank;
  float bottom=48.*f+17.*(grain-.5);
  float depth=smoothstep(bottom-22.,bottom+30.,y)*(1.-smoothstep(top-36.,top+22.,y));
  float a=depth*bank;
  // 飄離主雲的薄片。塔軸中心始終遮住圓簷。
  float mist=smoothstep(.018,.26,f+.055)*exp(-abs(y+32.)*.022);
  a=max(a,mist*edge*.85);
  a=max(a,(1.-smoothstep(100.,190.,x))*smoothstep(-18.,17.,y)*(1.-smoothstep(120.,148.,y)));
  float slope=mid-cloud(detail+vec2(-.28,.51));
  float light=smoothstep(.0,1.,(y-bottom)/max(85.,top)+slope*.68+f*.53);
  float rim=exp(-abs(top-y-14.)*.041)*bank;
  vec3 color=mix(shadow,sunlit,light);
  color+=.18*slope+.23*f+.16*rim;
  // 下方火源反照在雲底，中央亮，橫向隨雲隙擴散。
  float pulse=.95+.05*sin(clock*1.6);
  float heat=exp(-abs(y-22.+f*108.)*.009)*pulse;
  float spread=exp(-x*.0019);
  color=mix(color,fire,clamp(heat*(.13+spread*.91),0.,1.));
  color+=vec3(1.,.86,.53)*core*heat*.54;
  float down=-y;
  float beam=exp(-x*.029)+.5*exp(-x*.15);
  float ray=beam*smoothstep(-260.-lit*42.,5.,y)*(1.-smoothstep(156.,330.,y));
  float halo=exp(-length(p*vec2(.0048,.006)));
  float rays=field(vec2(p.x/(max(0.,down)+340.)*27.+t,6.));
  float below=1.-smoothstep(-45.,14.,y);
  float shafts=below*smoothstep(.42,.93,rays)*exp(-x*.003)*smoothstep(-360.,-40.,y)*.26;
  vec3 glow=mix(fire,vec3(1.,.985,.81),min(1.,.24+core));
  float veil=.34*halo+.33*ray+shafts;
  #if STYLE == 2
    // 暗雲下的金邊與斜射光。
    float streak=field(vec2((p.x-.44*down)/(max(0.,down)+460.)*45.-t,1.));
    veil+=.29*below*smoothstep(.4,1.,streak)*spread*smoothstep(-374.,-90.,y);
    color+=fire*heat*exp(-abs(y-bottom)*.041)*.67;
  #elif STYLE == 3
    // 透出雲隙的光環，頂部與雲層相交。
    float ring=abs(length(vec2(p.x,y+74.))-300.);
    // 12-16 製作人：月環燈光閃爍 → 整圈不規則明滅（兩個不同步的慢波＋偶發的亮閃），再加一顆沿環緩慢繞行的亮點。
    float flick=.74+.16*sin(clock*2.3)*sin(clock*5.1+1.3)+.10*sin(clock*11.7+field(vec2(clock*.9,2.))*6.);
    flick+=.55*smoothstep(.86,1.,field(vec2(clock*.31,7.)));
    float ang=atan(p.x,y+74.);
    float spark=exp(-pow(mod(ang-clock*.21+3.1416,6.2832)-3.1416,2.)*18.)*exp(-ring*.09);
    float arc=(.54*exp(-ring*.164)+.31*exp(-ring*.022))*smoothstep(-380.,-130.,y)*flick+spark*.9;
    veil+=arc;
    glow=mix(glow,vec3(.88,1.,1.),min(1.,arc*2.));
    // 12-16 製作人：塔頂雲霧繚繞 → 繞塔頂旋轉的薄霧帶（極座標噪聲隨時間轉動，越近塔軸越濃），受月環光染成冷青。
    vec2 c95=vec2(p.x*.55,y-118.);
    float r95=length(c95),a95=atan(c95.x,c95.y);
    float sw=cloud(vec2(a95*1.9+clock*.06+r95*.0065,r95*.011-clock*.02)*vec2(2.2,3.));
    float swirl=smoothstep(.40,.70,sw)*exp(-r95*.0042)*smoothstep(10.,60.,r95)*1.15;
    vec3 mistC=mix(vec3(.5,.6,.8),vec3(.86,1.,1.),.35+.65*flick*exp(-ring*.012));
    color=mix(color,mistC,swirl*(1.-a)*1.2);
    a=max(a,min(.9,swirl));
  #endif
  veil=(1.-a)*min(.84,veil)*smoothstep(-388.,-319.,y)*(1.-smoothstep(360.,460.,y));
  gl_FragColor=vec4((color*a+glow*veil)/max(.001,a+veil),(a+veil)*keep);
}`

export function duskTower(T, scene, load, quality, sky, sunDir, lit) {
  // 只讀本次網址。12-16 製作人選 C 月環當預設；?tower=a／b 看另兩款，?tower=0（或其他無效值）看 T99b 原版。
  const q = new URLSearchParams(globalThis.location?.search).get('tower')
  const key = q===null ? 'c' : q
  const style = ['a','b','c'].indexOf(key)+1
  const defines = style ? {STYLE:style} : {}
  const clock = {value:0}
  // 界門光縫（12-18 製作人問「熄燈塔附近的黃色光柱是什麼」）：原本是一根均勻的黃色圓柱，看起來像除錯用的標記。
  // 改成天空裂開的一道縫：面向鏡頭的長條（只繞 Y 軸轉），中間是會微微扭動、鋸齒狀的白金亮芯，
  // 兩側是往外散的柔光，光沿著縫緩緩往上流；下段最亮、往天空淡出。位置、高度、遠近淡出沿用原本的設定。
  // 用一般混色、不用加法，避免在藍天上過曝成青色。
  const seam = new T.Mesh(new T.PlaneGeometry(1,1,1,48),new T.ShaderMaterial({
    uniforms:{clock},
    toneMapped:false, fog:false, transparent:true, depthWrite:false, side:T.DoubleSide,
    vertexShader:`
      varying vec2 vUv;
      varying float dist;
      void main(){
        vUv=uv;
        vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;
        vec3 toC=cameraPosition-c;toC.y=0.;
        dist=length(toC);
        vec3 right=dist>.001?vec3(toC.z,0.,-toC.x)/dist:vec3(1.,0.,0.);
        // 寬 90 m（大部分是外圍柔光）、高 700 m
        vec3 w=c+right*position.x*90.+vec3(0.,position.y*700.,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`
      uniform float clock;
      varying vec2 vUv;
      varying float dist;
      void main(){
        float t=clock,h=vUv.y,x=(vUv.x-.5)*90.;
        // 鋸齒狀、會慢慢扭動的縫線
        float zig=sin(h*31.+t*.55)*1.1+sin(h*83.-t*1.1)*.55+sin(h*197.+t*.3)*.28+sin(h*7.+t*.2)*2.2*h;
        float d=abs(x-zig);
        float cw=mix(1.5,.45,h)*(.85+.15*sin(t*2.7+h*23.));
        float core=exp(-d*d/(cw*cw));
        // 光往上流的脈動
        float flow=.72+.28*sin(h*26.-t*2.4)*sin(h*9.+t*.8);
        float halo=exp(-d/(5.+14.*h))*.62*flow;
        float glowWide=exp(-d/(18.+30.*h))*.16;
        float fade=mix(.3,.62,smoothstep(140.,900.,dist));
        float vf=(1.-smoothstep(.04,fade,h))*smoothstep(0.,.012,h);
        // 兩側收至透明，近看時不露出整片平面的直邊。
        float a=clamp(core*.96+halo+glowWide,0.,1.)*vf*(1.-smoothstep(32.,45.,abs(x)));
        if(a<.004)discard;
        vec3 hot=vec3(1.,.975,.9),gold=vec3(1.,.8,.46),edge=vec3(.98,.66,.52);
        vec3 col=mix(mix(edge,gold,smoothstep(0.,.5,halo+core)),hot,clamp(core*1.2,0.,1.));
        gl_FragColor=vec4(col,a*.94);
      }`
  }))
  seam.name = '界門光縫'
  seam.frustumCulled = false
  seam.renderOrder = -7
  seam.position.set(325,360,-542)
  scene.add(seam)
  const base = new T.Vector3(944,120,-1988)
  const root = new T.Group()
  root.name = 'DT1'
  root.position.copy(base)
  root.rotation.y = Math.atan2(560-1544,2538-236)
  const data = new Uint8Array(128*128)
  let seed = 13581
  for(let i=0;i<data.length;i++){
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    data[i] = seed>>>24
  }
  const noiseMap = new T.DataTexture(data,128,128,T.LuminanceFormat)
  noiseMap.magFilter = noiseMap.minFilter = T.LinearFilter
  noiseMap.wrapS = noiseMap.wrapT = T.RepeatWrapping
  noiseMap.needsUpdate = true
  const cap = new T.Mesh(new T.PlaneGeometry(2840,880), new T.ShaderMaterial({
    uniforms:{clock,lit,noiseMap:{value:noiseMap}}, defines,vertexShader:capVS,fragmentShader:style ? trialCloud : capFS,
    transparent:true,depthWrite:false,toneMapped:false,fog:false
  }))
  cap.position.y = 830
  cap.renderOrder = -8
  root.add(cap)
  root.visible = false
  scene.add(root)
  let current, wanted
  async function select(q){
    const name = q==='high'?'DT1':'DT1f'
    if(wanted===name)return
    wanted = name
    for(const key of [name,name==='DT1'?'DT1f':'DT1']){
      try{
        if(wanted!==name)return
        const model = await load(key)
        if(wanted!==name || current?.name===key)return
        const src = model.getObjectByProperty('isMesh',true)
        const bounds = model.userData.bb
        const k = 900/(bounds.max.y-bounds.min.y)
        const tower = new T.Mesh(src.geometry,new T.ShaderMaterial({
          uniforms:{base:{value:base},sky:{value:sky},sunDir:{value:sunDir},lit,albedo:{value:src.material.map}},
          defines,vertexShader:stoneVS,fragmentShader:stoneFS,toneMapped:false,fog:false,transparent:true
        }))
        tower.renderOrder = -10 // 先於半透明的遠山（-9）和雲帶（-8）
        tower.name = key
        tower.applyMatrix4(src.matrixWorld)
        tower.position.y -= bounds.min.y
        tower.position.multiplyScalar(k)
        tower.scale.multiplyScalar(k)
        if(current){
          root.remove(current)
          // 這兩件只供遠景塔使用。切回時由 mdl 快取重用 CPU 資料。
          current.geometry.dispose()
          current.material.uniforms.albedo.value.dispose()
          current.material.dispose()
        }
        root.add(tower)
        current = tower
        root.visible = true
        return
      }catch(e){console.warn('熄燈之塔載入失敗',key,e)}
    }
  }
  // 月環下的雲隙光與塔共用朝向、時計和噪聲。只為預設月環建立一張薄幕。
  let rays
  function beams(level) {
    if (style !== 3) return
    const tier = level === 'extreme' ? 2 : level === 'ultra' ? 1 : 0
    if (!rays && tier) {
      rays = new T.Mesh(new T.PlaneGeometry(1600,900).translate(0,-350,0), new T.ShaderMaterial({
        uniforms:{clock,noiseMap:{value:noiseMap},tier:{value:tier}},
        vertexShader:capVS, transparent:true,depthWrite:false,toneMapped:false,fog:false,
        fragmentShader:`
          uniform float tier,clock;
          uniform sampler2D noiseMap;
          varying vec2 p;
          void main(){
            // 從雲底扇形散開，淡入淡出都在薄幕內完成，塔軸中央保留輪廓。
            float h=-p.y-50.;
            float mask=smoothstep(-48.,30.,h)*(1.-smoothstep(260.,738.,h));
            float x=p.x/(1.+max(0.,h)*.0022);
            mask*=smoothstep(28.,78.,abs(p.x))*(1.-smoothstep(530.,780.,abs(p.x)));
            float t=clock*.008;
            float cloud=texture2D(noiseMap,vec2(x*.00058+t,.35)).r;
            float dust=texture2D(noiseMap,vec2(x*.0023-t,.56)).r;
            float gap=exp(-abs(x+178.)*.024)+.85*exp(-abs(x-151.)*.032);
            float strands=smoothstep(.39,.91,cloud*.77+.23*dust);
            float rays=gap*(.6+.45*cloud)+strands*.43;
            if(tier>1.5){
              float filaments=texture2D(noiseMap,vec2(x*.004+t,.69)).r;
              rays+=.22*filaments*strands+.55*exp(-abs(abs(x)-268.)*.045);
            }
            float band=1.-smoothstep(238.,340.,abs(x));
            vec3 color=mix(vec3(.19,.39,.70),vec3(.42,.94,1.),smoothstep(.05,.48,rays));
            color=mix(color,vec3(.96,1.,1.),smoothstep(.45,1.12,rays));
            float alpha=band*mask*min(.87,.21+.72*rays)*(tier>1.5?1.:.59);
            gl_FragColor=vec4(color,alpha);
          }`
      }))
      rays.name = '月環雲隙光'
      rays.renderOrder = -7
      rays.position.y = cap.position.y
      root.add(rays)
    }
    if (rays) {
      rays.visible = tier > 0
      rays.material.uniforms.tier.value = tier
    }
  }
  return {ready:select(quality), select, clock, beams}
}
