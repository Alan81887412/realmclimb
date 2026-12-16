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
  float air=clamp(.125+length(cameraPosition-base)*.00014,0.,.60);
  c=mix(c,sky,air);
  // 五段玻璃位於外廊。高度、徑向、深色遮罩一起篩掉塔心、簷口與石柱。
  float bulbs=lamp(h,r,1.,.178,.175)+lamp(h,r,2.,.308,.141)+lamp(h,r,3.,.535,.096)
             +lamp(h,r,4.,.699,.064)+lamp(h,r,5.,.86,.058);
  c=mix(c,vec3(1.,.79,.43),bulbs*(1.-smoothstep(.31,.62,l))*.79);
  gl_FragColor=vec4(c,1.);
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
  vec2 q=p/vec2(355.,99.);
  vec2 uv=p*.014+vec2(clock*.024,0.);
  float f=billow(uv);
  float fine=billow(uv*3.1-vec2(clock*.042,0.));
  float body=1.-length(q)+.74*(f-.5)+.28*(fine-.5);
  float core=1.-length(p/vec2(140.,74.));
  float a=smoothstep(-.11,.18,max(body,core));
  float top=smoothstep(-.8,.95,q.y+f*.9+fine*.55-.68);
  vec3 c=mix(vec3(.48,.57,.72),vec3(1.,.985,.94),top);
  c+=.13*(fine-.5)+.08*(f-.5);
  float line=abs(p.x);
  float shaft=exp(-line*.023)+.52*exp(-line*.13);
  float ray=shaft*smoothstep(-195.-lit*43.,-15.,p.y)*(1.-smoothstep(80.,240.,p.y));
  float glow=exp(-length(p*vec2(.009,.014)));
  c=mix(c,vec3(1.,.91,.72),min(.7,.45*glow+.19*ray));
  float veil=(1.-a)*min(.45,ray*.26+glow*.22);
  gl_FragColor=vec4((c*a+vec3(1.,.91,.69)*veil)/max(.001,a+veil),a+veil);
}`

export function duskTower(T, scene, load, quality, sky, sunDir, lit) {
  // 界門沿用原本的半徑與高度。顯示色混合，避免加法混色在藍天上過曝成青色。
  const seam = new T.Mesh(new T.CylinderGeometry(2.5,2.5,700,10,1,true),new T.ShaderMaterial({
    toneMapped:false, fog:false, transparent:true, depthWrite:false,
    vertexShader:`
      varying float h,dist;
      void main(){
        h=uv.y;
        vec4 w=modelMatrix*vec4(position,1.);
        dist=length(cameraPosition.xz-w.xz);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`
      varying float h,dist;
      void main(){
        float fade=mix(.26,.56,smoothstep(140.,900.,dist));
        float a=1.-smoothstep(.06,fade,h);
        gl_FragColor=vec4(mix(vec3(1.,.965,.79),vec3(1.,.81,.47),h/fade),.92*a);
      }`
  }))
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
  const clock = {value:0}
  const cap = new T.Mesh(new T.PlaneGeometry(1040,880), new T.ShaderMaterial({
    uniforms:{clock,lit,noiseMap:{value:noiseMap}}, vertexShader:capVS,fragmentShader:capFS,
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
          vertexShader:stoneVS,fragmentShader:stoneFS,toneMapped:false,fog:false
        }))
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
  return {ready:select(quality), select, clock}
}
