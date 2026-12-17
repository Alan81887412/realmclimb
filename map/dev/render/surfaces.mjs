// 高畫質的材質細節。沿用地圖原本的權重、地形高度圖及手繪紋理。
// 從世界位置的螢幕微分重建表面梯度。低掠角與遠景逐漸減弱，避免碎亮點。
const relief = `
float relief83(vec3 p,vec3 n,float height){
#if __VERSION__ >= 300
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 a=cross(dy,n),b=cross(n,dx);
 float det=dot(dx,a);
 vec3 grad=sign(det)*(a*dFdx(height)+b*dFdy(height))/max(abs(det),.000001);
 vec3 light=normalize(vec3(-.45,.75,.35));
 return clamp(dot(normalize(n-grad)-n,light),-.46,.4)*(1.-smoothstep(.045,.21,max(length(dx),length(dy))));
#else
 return 0.;
#endif
}
`

// 零星碎石使用世界座標。視距越遠越淡，防止移動時出現單像素亮點。
const gravel = `
float chip90(vec2 xy){
 vec2 tile=floor(xy);
 vec3 id=fract(tile.xyx*vec3(.1031,.1030,.0973));
 id+=dot(id,id.yzx+33.33);
 vec3 r=fract((id.xxy+id.yzz)*id.zyx);
 vec2 d=fract(xy)-.5-(r.xy-.5)*.52;
 d.y+=d.x*(r.z-.5);d.x*=1.38;
 float stone=1.-smoothstep(.085,.18,length(d));
 float base=1.-smoothstep(.11,.24,length(d+vec2(.028,-.032)));
 return (stone*(.3+.32*r.y)-base*.31)*smoothstep(.37,.7,r.z);
}
`

// r128 陰影圖是 RGBA 打包深度。水面沿用同一張日光深度，僅近岸做四點過濾。
function waterShadow(sh, s, sun, land) {
  const shadow = sun.shadow
  if (!shadow.map) return s
  sh.uniforms.bankDepth = land.bankDepth
  sh.uniforms.bankVP = { value: shadow.matrix }
  sh.uniforms.bankPixel = { value: 1 / shadow.mapSize.x }
  return (
    `
 #include <packing>
 uniform sampler2D bankDepth;
 uniform mat4 bankVP;
 uniform float bankPixel;
 float shaded90(vec3 uv, vec2 d){
  return step(unpackRGBAToDepth(texture2D(bankDepth,uv.xy+d*bankPixel)),uv.z-.00023);
 }
 ` +
    s.replace(
      'float a=mix(.42',
      `
 vec3 lightUV=(bankVP*vec4(vW,1.)).xyz;
 if(max(abs(lightUV.x-.5),abs(lightUV.y-.5))<.499){
  float occlusion=.25*(shaded90(lightUV,vec2(-.6,-.6))+shaded90(lightUV,vec2(.6,-.6))
                +shaded90(lightUV,vec2(-.6,.6))+shaded90(lightUV,vec2(.6,.6)));
  col*=mix(vec3(1.),vec3(.29,.41,.53),occlusion*(1.-smoothstep(26.,48.,distance(cameraPosition,vW))));
 }
 float a=mix(.42`,
    )
  )
}

// 12-16 天空雲用的平滑值雜訊（五階 quintic 插值、不吃貼圖解析度）
const SKY_NOISE95 = `
float h95(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n95(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h95(i),h95(i+vec2(1.,0.)),u.x),mix(h95(i+vec2(0.,1.)),h95(i+1.),u.x),u.y);}
float fbm95(vec2 p){float v=0.,a=.5;mat2 r=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n95(p);p=r*p+vec2(3.1,1.7);a*=.5;}return v/.97;}
`
export function surfaceKind(m) {
  if ((m.skinning || m.userData.srgb) && (m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return 'figure'
  if (!m.isMeshPhongMaterial || !m.map) return ''
  const name = m.map.name
  if (/^(DK1|BR1|PL1)/.test(name)) return 'timber'
  if (/^(OT1|OB1)/.test(name)) return 'platform'
  if (/^SG1/.test(name)) return 'signal'
  if (/^A24/.test(name)) return 'stall'
  if (/^(A38L|P5[nf]?_)/.test(name)) return 'hearth'
  return 'object'
}

function modelFinish(sh, s, kind, land) {
  const at = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  // 創角身體會先展開 normal_fragment_maps。以 r128 的最終光照輸出為錨點。
  if (kind === 'figure')
    return s.replace(
      at,
      `
   vec3 view91=normalize(vViewPosition);
   vec3 nw91=normal*mat3(viewMatrix);
   float rim91=pow(1.-clamp(dot(normal,view91),0.,1.),3.);
   float up91=smoothstep(-.52,.8,nw91.y);
   float sun91=smoothstep(-.4,.8,dot(nw91,vec3(-.48,.8,.37)));
   float value91=dot(diffuseColor.rgb,vec3(.26,.62,.12));
   // 半球光下的臉頰與衣褶原本接近同色。用平滑法線補側光，避免放大毛孔與髮絲雜訊。
   #ifndef FLAT_SHADED
    vec3 soft91=normalize(vNormal);
    #ifdef DOUBLE_SIDED
     if(!gl_FrontFacing) soft91=-soft91;
    #endif
    float side91=smoothstep(-.62,.7,dot(soft91,vec3(-.66,.73,.17)));
    vec3 bounce91=mix(vec3(-.38,-.39,-.29),vec3(.12,.10,.076),side91);
    outgoingLight+=reflectedLight.indirectDiffuse*bounce91;
   #endif
   // 收斂鏡面與過亮的漫反射，保留受擊閃光、換裝顏色和臉部遮罩。
   outgoingLight-=.54*(reflectedLight.directSpecular+reflectedLight.indirectSpecular);
   outgoingLight-=.21*smoothstep(.24,.87,value91)*reflectedLight.directDiffuse;
   outgoingLight+=diffuseColor.rgb*mix(vec3(.026,.042,.078),vec3(.122,.096,.065),sun91)*(.35+.65*up91);
   outgoingLight+=rim91*(.16+.84*up91)*mix(vec3(.044,.086,.145),vec3(.21,.145,.073),sun91);
   ` + at,
    )
  if (!s.includes('#include <normal_fragment_maps>')) return s
  if (kind === 'platform' || kind === 'signal')
    return s.replace(
      at,
      `
    vec3 nw91=normal*mat3(viewMatrix);
    float top91=smoothstep(-.23,.85,nw91.y);
    float y91=dot(outgoingLight,vec3(.26,.62,.12));
    float rim91=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
    ${
      kind === 'platform'
        ? `
    // 觀測台的暖色木柱退飽和，頂面帶日曬灰，背光橫樑保留暗部。
    float wood91=smoothstep(.02,.13,diffuseColor.r-diffuseColor.b);
    vec3 weather91=mix(outgoingLight,vec3(y91),.31+.25*top91);
    outgoingLight=mix(outgoingLight,weather91*vec3(.77,.87,.97)*(.69+.45*top91),wood91);
    outgoingLight+=vec3(.021,.028,.04)*rim91*top91;
    `
        : `
    // 信號柱補上黃銅邊緣反射，沿用原有點燈事件。
    outgoingLight+=vec3(.32,.17,.05)*rim91*(.32+.68*top91);
    outgoingLight+=vec3(.38,.32,.17)*pow(max(0.,dot(nw91,vec3(-.45,.86,.23))),22.);
    `
    }
    ` + at,
    )
  if (sh.uniforms.uPP || sh.uniforms.cvBand) {
    // 模型標準化後樹根在 0，樹頂在 1。同一棵樹各級共用實例原點。
    if (sh.uniforms.uPP) {
      sh.vertexShader =
        'varying vec2 tree91;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        tree91=vec2(position.y,fract(dot(instanceMatrix[3].xz,vec2(.135,.377))));`,
        )
      s =
        'varying vec2 tree91;\n' +
        s.replace(
          at,
          `
        float root91=1.-smoothstep(.0,.145,tree91.x);
        outgoingLight*=mix(vec3(.53,.62,.54),vec3(1.),1.-root91);
        outgoingLight*=mix(vec3(.69,.84,.93),vec3(1.05,1.,.89),tree91.y);
        outgoingLight*=mix(vec3(.84,.9,.96),vec3(1.),smoothstep(.17,.81,tree91.x));
      ` + at,
        )
    } else if (s.includes('varying float vHy;')) {
      // 石楠花由根部的暗紫過渡到花穗的粉白色，保留底層綠葉。
      s = s.replace(
        at,
        `
        float bloom91=smoothstep(.01,.14,diffuseColor.b-diffuseColor.g);
        float tip91=smoothstep(.28,.96,vHy+.13*sin(vCw.x*8.+vCw.z*11.));
        outgoingLight*=mix(vec3(1.),mix(vec3(.52,.39,.67),vec3(1.14,1.,.96),tip91),bloom91);
      ` + at,
      )
    }
    // 樹冠朝天的嫩葉與背光低枝分開著色，保留原本的紫花及樹幹。
    return s.replace(
      at,
      `
   float leaf90=smoothstep(.005,.085,diffuseColor.g-diffuseColor.r*.83);
   float light90=smoothstep(-.6,.88,(normal*mat3(viewMatrix)).y);
   outgoingLight*=mix(vec3(1.),mix(vec3(.57,.71,.79),vec3(1.12,1.03,.94),light90),leaf90);
   ` + at,
    )
  }
  if (kind === 'object') return s
  sh.uniforms.hearth90 = land.hearth
  const timber =
    kind === 'timber'
      ? `
   float wood90=smoothstep(.025,.13,diffuseColor.r-diffuseColor.b);
   float exposure90=.5+.25*sin(p90.x*1.7+p90.z*.81)+.25*sin(p90.z*2.9-p90.x*.51);
   float value90=dot(diffuseColor.rgb,vec3(.28,.56,.16));
   float fresnel90=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
   diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(value90),.15+.19*exposure90)*vec3(.73,.79,.75)*(.75+.32*exposure90),wood90);
   totalEmissiveRadiance+=vec3(.026,.041,.05)*fresnel90*wood90;
 `
      : ''
  const cloth =
    kind === 'stall'
      ? `
   float fabric90=smoothstep(.32,.8,(normal*mat3(viewMatrix)).y)*smoothstep(.06,.3,max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b));
   float thread90=sin(p90.x*122.)*sin(p90.z*109.)*(1.-smoothstep(3.,8.,length(vViewPosition)));
   diffuseColor.rgb*=1.+fabric90*(.105*thread90-.21+.18*cos(16.*p90.x+11.*p90.z));
 `
      : ''
  return (
    'uniform vec3 hearth90;\n' +
    s.replace(
      '#include <emissivemap_fragment>',
      `
   #include <emissivemap_fragment>
   vec3 p90=cameraPosition-vViewPosition*mat3(viewMatrix);
   ${timber}
   ${cloth}
   vec3 toFire90=hearth90-p90;
   float falloff90=max(0.,1.-dot(toFire90,toFire90)*.052);
   float facing90=max(0.,dot(normal*mat3(viewMatrix),toFire90)*inversesqrt(.12+dot(toFire90,toFire90)));
   totalEmissiveRadiance+=vec3(1.,.28,.038)*diffuseColor.rgb*falloff90*falloff90*(.28+1.28*facing90);
 `,
    )
  )
}

// 草原與林地共用世界座標，跨近草、遠草及地表時不會換色。
// 遊戲 X、Y 換到著色器為 X-600、550-Y。萊特岬舊信號柱旁是戰場。
const meadow91 = `
uniform float seconds91;
float clearing91(vec2 q){
 vec2 d=(q-vec2(-18.,191.))*vec2(.088,.127);
 return 1.-smoothstep(.14,1.18,dot(d,d)+.17*sin(q.x*1.27)*sin(q.y*.89));
}
float forest91(vec2 q){
 return (1.-smoothstep(-293.,-235.,q.x))*(1.-smoothstep(-14.,43.,q.y+6.*sin(q.x*.1)));
}
vec3 pasture91(vec2 q){
 float wave=.5+.27*sin(.093*q.x+.047*q.y+.65*sin(.21*q.y))+.23*sin(.139*q.y-.052*q.x);
 float shade=smoothstep(.31,.8,wave+.18*sin(.041*q.x+.082*q.y-seconds91*.043));
 vec3 sun=mix(vec3(.78,.87,.99),vec3(1.09,1.,.87),shade);
 return mix(sun,sun*vec3(.94,1.045,1.15),forest91(q));
}
`

// 借用地形原有的低頻雜訊與石紋。讓邊界山壁的岩脊穿過低雲，近處沿用原始地表。
const ridge91 = `
vec3 ridge91(vec3 p,vec3 n,float noise91,float rock){
 float d=distance(eye91,p);
 float crease=sin(dot(p.xz,vec2(.095,.137))+p.y*.037+noise91*5.);
 float fold=smoothstep(.28,.79,noise91+.19*crease+.24*(rock-.5));
 float lit=dot(n,vec3(-.79,.09,.61));
 float cloud=smoothstep(22.,47.,p.y)*(1.-smoothstep(47.,76.,p.y+crease*7.+noise91*15.));
 vec3 c=mix(vec3(.093,.19,.292),vec3(.26,.417,.511),fold)*(.88+.47*lit+.4*(rock-.48));
 c=mix(c,vec3(.45,.573,.661),cloud*.48);
 return mix(c,vec3(.5,.61,.71),smoothstep(260.,780.,d+p.y*.46+70.*noise91));
}
`

function ground(sh, s, land) {
  sh.uniforms.eye91 = land.eye
  sh.uniforms.seconds91 = land.seconds
  sh.uniforms.contacts90 = land.contacts
  sh.uniforms.hearth90 = land.hearth
  return (
    'uniform vec3 contacts90[4],hearth90,eye91;\n' +
    ridge91 +
    meadow91 +
    gravel +
    relief +
    s
      .replace(
        'vec3 gr=tt(tGr,q,0.143,m);',
        `
    vec3 gr=tt(tGr,q,0.143,m);
    float path83=vAw.w;
    float grain83=texture2D(tDi,mat2(.84,-.54,.54,.84)*q*.83).r-.62;
    float edge83=grain83*.63+(texture2D(tG,q*.29).r-.66)*.42;
    vec2 wt83=smoothstep(vec2(.025),vec2(.975),vAw.xw+edge83*vAw.xw*(1.-vAw.xw)*3.);
    float veins83=texture2D(tGr,q*.72,-.35).g-.71;
    gr*=1.+veins83*.87;
    float grit90=0.;
    // 西門到舊郵筒的環道路段。車轍隨路肩彎曲並在兩端收淡。
    vec2 road90=q-vec2(-180.,295.);
    vec2 dir90=normalize(vec2(68.,10.));
    float along90=dot(road90,dir90);
    float cross90=dot(road90,vec2(-dir90.y,dir90.x))+.22*sin(along90*.42)+.1*sin(along90*.75)+.21*edge83;
    float span90=smoothstep(.0,4.,along90)*(1.-smoothstep(63.,68.,along90));
    float rut90=abs(abs(cross90)-.79);
    float worn90=(.09*(1.-smoothstep(.12,.34,rut90))-.36*(1.-smoothstep(.04,.145,rut90)))*span90;
    if(vAw.x>.01){
     float near90=1.-smoothstep(7.,19.,distance(eye91,vWp));
     grit90=(chip90(q*4.8)+chip90(mat2(.8,-.6,.6,.8)*q*9.2)*.78)*near90 + worn90*(.46+.49*smoothstep(.48,.76,nLo));
    }
    `,
      )
      .replace('0.82*tone,vAw.x', '(.83*tone+grit90+grain83*.68+(nLo-.63)*.31),wt83.x')
      .replace('texture2D(tTown,tu)', 'texture2D(tTown,tu+vec2(edge83,veins83)*1.76/uTB.zw)')
      .replace('smoothstep(.32,.68,sp.g+nz*.34)', 'smoothstep(.18,.79,sp.g+nz*.34+veins83*.9)')
      .replace('smoothstep(.3,.62,sp.r+nz*.32)', 'smoothstep(.17,.83,sp.r+nz*.32)')
      .replace('sp.r+nz*.32);', 'sp.r+nz*.32+edge83);path83=max(path83,rw);')
      .replace('smoothstep(0.78,0.5,n.y)', '1.-smoothstep(.46,.83,n.y)')
      .replace('c=mix(c,rk,vAw.y);', 'c=mix(c,rk,clamp(vAw.y+vAw.y*(1.-vAw.y)*(edge83+veins83)*1.75,0.,1.));')
      .replace('0.80*tone,vAw.w', '0.80*tone,wt83.y')

      .replace(
        'vec3 dh=vWp-hero79;',
        `
    float value83=dot(c,vec3(.28,.61,.11));
    float cracks83=1.-smoothstep(.22,.48,value83);
    float land83=clamp(1.-dot(vAw,vec4(1.)),0.,1.)*(1.-path83);
    float height83=(value83-.44)*.087+grain83*.019-path83*cracks83*.022;
    float lit83=relief83(vWp,normalize(vWn),height83);
    c*=1.+lit83*.65+grain83*.43;
    c*=mix(vec3(1.),vec3(.84,.97,.97)+vec3(.19,.11,-.05)*smoothstep(.55,.84,nLo),land83);
    float forestFloor=forest91(q)*smoothstep(.51,.77,nLo+.16*edge83);
    vec3 turf91=c*pasture91(q);
    turf91=mix(turf91,turf91*vec3(1.23,.91,.95),forestFloor);
    float wear91=.82*clearing91(q)*smoothstep(.39,.85,nLo+grain83*.64+edge83*.37);
    turf91=mix(turf91,vec3(.47,.37,.22)*(.93+grain83*.77+veins83*.21),wear91);
    c=mix(c,turf91,land83);
    float moss90=smoothstep(.59,.79,texture2D(tG,q*.036).r)*cracks83*path83;
    c*=1.+path83*(.03-cracks83*.31);
    c=mix(c,c*vec3(.55,.84,.47),moss90*.86);
    c*=1.+path83*(texture2D(tG,q*.018).r-.63)*.59;
    // 灰燼及石面反光以原有營火中心為準，遮擋與物件仍由遊戲處理。
    vec2 camp90=vWp.xz-hearth90.xz;
    float ash90=dot(camp90,camp90);
    c*=1.-.38*(1.-smoothstep(1.4,4.5,ash90+grain83));
    c+=vec3(.27,.096,.012)*(1.-smoothstep(.75,7.,ash90));

    c=mix(c,vec3(.075,.116,.09),.21*vAw.y*smoothstep(.32,.61,nLo));
    vec3 dh=vWp-hero79;`,
      )
      .replace(
        'float fine79=',
        `
      float occlusion90=0.;
      for(int idx=0;idx<4;idx++){
        vec3 delta90=(vWp-contacts90[idx])*vec3(1.9,2.4,1.9);
        float shade90=max(0.,1.-dot(delta90,delta90));
        occlusion90=max(occlusion90,shade90*shade90);
      }
      contact*=1.-.51*occlusion90;
      float fine79=`,
      )
      .replace('fine79*.55', 'fine79*.74')
      .replace('vec3(.68,.44,.26)', 'vec3(1.06,.72,.43)')
  )
}

function water(s) {
  return s
    .replace(
      'col=mix(col*vec3(.72,1.07,1.09),sky79,.1+.69*F);',
      `
    // 以高度圖近似倒影，只取地形，沒有額外的場景 pass。
    vec2 ray83=reflected.xz*vec2(du.x,-dv.y)/uHT.x;
    float bank83=0.;
    if(uOK>.5){
      for(int j=1;j<=5;j++){
        float travel=float(j*j)*1.72;
        vec2 at83=tc+ray83*travel;
        float high83=texture2D(tH,at83).r-vW.y-travel*max(.01,reflected.y);
        bank83=max(bank83,smoothstep(-.65,.75,high83));
      }
    }
    bank83*=1.-smoothstep(30.,98.,distance(cameraPosition,vW));
    vec3 tint83=mix(vec3(.135,.56,.44),vec3(.006,.093,.152),smoothstep(.16,2.45,dep));
    vec3 bankColor=mix(vec3(.16,.115,.067),vec3(.033,.114,.071),smoothstep(.31,.74,l1));
    vec3 mirror83=mix(sky79,bankColor,bank83);
    col=mix(col*.71,tint83*(.61+.72*l1),.72);
    col=mix(col,mirror83,clamp(.075+.68*F+.26*bank83,0.,.88));
    `,
    )
    .replace(
      'float crest=dist-',
      `
    float shoal90=1.-smoothstep(.08,.75,dep);
    col+=vec3(.21,.27,.15)*shoal90*smoothstep(.48,.82,texture2D(tF,r2*.24+vec2(0.,uT*.025)).r);
    float lace83=texture2D(tF,p*.39+fd*(fm*.17+uT*.032)).r;
    float crest=dist-`,
    )
    .replace(
      'col=mix(col,sRGBToLinear(vec4(.96',
      `
    float ripple83=dist-1.16+.33*sin(uT*1.49+fm2*4.)+.35*(fm-.45);
    foam=max(foam,smoothstep(.31,.75,lace83+fm*.33)*exp(-ripple83*ripple83*17.)*.76);
    foam=max(foam,(1.-smoothstep(.07,.28,dist+.22*(lace83-.6)))*.92);
    col=mix(col,sRGBToLinear(vec4(.96`,
    )
}

// 12-16 T112：中畫質（auto 常選到）原本沒套飄雲，天空仍是放大的雜訊貼圖 → 高、中畫質共用
export function skyClouds(u, s, land) {
    u.seconds91 = land.seconds
    u.warm91 = land.warmth
    return (
      'uniform float seconds91,warm91;\n' + SKY_NOISE95 +
      s
        .replace(
          'vec2 uv79=vP.xz/(h+.12)*vec2(.055,.033);',
          `
    vec2 uv79=vP.xz/(h+.105)*vec2(.034,.025)+seconds91*vec2(.00042,.00016);`,
        )
        .replace(
          'c=sRGBToLinear(vec4(c,1.)).rgb;',
          `
    // 12-16 製作人：天空雲是糊的方塊（小張雜訊貼圖被放大）→ 改成程式產生的平滑雲（多層 fbm＋扭曲），隨遊戲秒數飄移變形；
    //   朝太陽方向再取樣一次估算自遮蔽：受光面亮白、雲底與厚處偏灰藍。
    // 12-17 製作人：天上白雲要做到熄燈之塔那片橫向寫實雲的品質 → 改用同樣的做法：
    //   順風拉長的雲帶（橫向）、三層不同速度的噪聲（大塊形狀／中層翻捲／細碎邊）、往太陽方向取樣估算受光面、
    //   厚的雲核偏灰藍、薄邊透光帶金白邊；雲底平、雲頂翻捲。
    vec2 q95=vP.xz/(h+.105)*.62;
    const mat2 wr95=mat2(.894,.447,-.447,.894);   // 風向
    vec2 a95=wr95*q95*vec2(.82,1.08);             // 12-18：原本順風拉長成條狀、看起來糊 → 只略拉長，成團的積雲
    vec2 wind95=vec2(seconds91*.0105,0.);
    float coarse95=fbm95(a95*.9+wind95);
    vec2 d95v=a95*2.7+vec2(-seconds91*.017,coarse95*.85);
    float mid95=fbm95(d95v);
    float grain95=n95(d95v*3.6+vec2(seconds91*.01,mid95*1.7));
    float d95=(coarse95-.5)*.74+(mid95-.5)*.34+(grain95-.5)*.2+.5;   // 12-18：細碎邊多一點，雲緣有翻捲
    float base95=coarse95;
    vec2 sdir95=wr95*normalize(sd.xz+vec2(1e-4))*vec2(.55,1.25);
    float s95=(fbm95(a95*.9+wind95+sdir95*.05)-.5)*.74+(mid95-.5)*.34+.5;
    float vapor83=d95;
    float cover83=smoothstep(.50,.545,vapor83)*smoothstep(.008,.145,h);   // 12-18：邊緣收緊，雲形清楚不糊
    float thick95=smoothstep(.56,.80,vapor83);
    float lit95=clamp((vapor83-s95)*11.+.55,0.,1.);   // 12-18：受光／背光對比加大（塔雲的立體感）
    float shade95=clamp((1.-lit95)*.75+thick95*.55,0.,1.);
    float sun83=pow(max(0.,dot(vP,sd)),6.);
    vec3 blue83=mix(vec3(.75,.85,.94),vec3(.105,.385,.714),smoothstep(.0,.69,pow(h,.69)));
    vec3 cloud83=mix(vec3(1.,.985,.955),vec3(.50,.565,.69),shade95);cloud83=mix(cloud83,cloud83*vec3(.86,.89,.96),smoothstep(.70,.92,vapor83));
    cloud83+=vec3(.10,.09,.07)*(1.-thick95)*lit95;   // 薄邊受光、偏暖白（塔雲的 rim）
    // 朝日側薄雲有金邊，背光雲底留冷色。低空漸淡接回地平線。
    float nearSun91=smoothstep(-.25,.96,dot(normalize(vP),sd));
    float edge91=4.*cover83*(1.-cover83);
    float haze91=warm91*nearSun91*(1.-smoothstep(.0,.54,h));
    cloud83=mix(vec3(.88,.92,.96),cloud83,smoothstep(.47,.56,vapor83));
    cloud83+=vec3(.20,.10,.018)*(warm91*.51+edge91)*nearSun91;
    blue83=mix(blue83,vec3(1.,.775,.545),haze91*.54);
    c=mix(blue83,cloud83,cover83);
    c=mix(vec3(.81,.88,.92),c,smoothstep(.0,.08,h));
    c=sRGBToLinear(vec4(c,1.)).rgb;`,
        )
    )
}

export function surfaces(sh, s, sun, kind, land) {
  const u = sh.uniforms
  if (u.tGr) return ground(sh, s, land)
  if (u.tW) return waterShadow(sh, water(s), sun, land)
  if (kind) return modelFinish(sh, s, kind, land)
  if (u.uS && s.includes('varying vec3 vWP;'))
    return (
      relief +
      s.replace(
        'diffuseColor*=sRGBToLinear(tx);',
        `
    float grit=texture2D(map,(vWP.xz+vWP.y*vec2(.42,.87))*uS*3.7).r-.52;
    float plane=relief83(vWP,normalize(vWN),tx.g*.063+grit*.012);
    tx.rgb*=1.+grit*.58+plane*.73;
    diffuseColor*=sRGBToLinear(tx);`,
      )
    )
  if (u.fogK) return s.replace('hz,1.)).rgb,fogK', 'hz,1.)).rgb*vec3(.62,.79,.96),fogK*.69')
  if (u.sd) return skyClouds(u, s, land)
  if (u.grassBand || (u.band && !u.atlas)) {
    u.seconds91 = land.seconds
    const coord = u.grassBand ? 'instanceMatrix[3].xz' : 'cell.xz'
    sh.vertexShader =
      meadow91 +
      sh.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
       vColor.xyz*=pasture91(${coord})*mix(vec3(1.),vec3(.94,.81,.68),clearing91(${coord}));`,
      )
  }
  if (u.grassBand) {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      vec2 patch90=instanceMatrix[3].xz;
      float sway90=.5+.27*sin(patch90.x*.94+patch90.y*1.38)+.23*sin(patch90.y*.76-patch90.x*.47);
      float tip90=smoothstep(.02,.37,position.y);
      vColor.xyz*=mix(vec3(.80,.86,.80),vec3(1.04,1.,.97),tip90);
      vColor.xyz*=mix(vec3(.79,.915,1.04),vec3(1.12,1.,.92),sway90);
    `,
    )

    sh.vertexShader = sh.vertexShader.replace(
      'float hh=transformed.y;',
      `
     float gust83=sin(dot(ip.xz,vec2(.32,.17))-uT*1.94)+.47*cos(ip.x*.92-ip.z*.61-uT*3.1);
     // 戰場中央是踩伏的草，留下飛撲和扇形預警的視線。
     transformed.y*=(.83+.29*sway90)*(1.-(.44+.19*sway90)*clearing91(patch90));
     float hh=transformed.y*transformed.y*2.7;
     vec2 breeze83=vec2(.16,.074)*gust83*hh;
     // 草簇有各自的旋轉，將同一世界風向轉回葉片空間。
     transformed.xz+=breeze83*mat2(instanceMatrix[0].xz,instanceMatrix[2].xz);
    `,
    )
  }
  return s
}
