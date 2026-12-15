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

export function surfaceKind(m) {
  if (m.skinning && (m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return 'figure'
  if (!m.isMeshPhongMaterial || !m.map) return ''
  const name = m.map.name
  if (/^(DK1|BR1|PL1)/.test(name)) return 'timber'
  if (/^A24/.test(name)) return 'stall'
  if (/^(A38L|P5[nf]?_)/.test(name)) return 'hearth'
  return 'object'
}

function modelFinish(sh, s, kind, land) {
  if (!kind || !s.includes('#include <normal_fragment_maps>')) return s
  const at = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  if (kind === 'figure')
    return s.replace(
      at,
      `
   vec3 eye90=normalize(vViewPosition);
   float edge90=pow(1.-clamp(dot(normal,eye90),0.,1.),3.);
   float sky90=smoothstep(-.24,.78,(normal*mat3(viewMatrix)).y);
   outgoingLight+=vec3(.038,.056,.076)*edge90*(.14+.86*sky90);
   outgoingLight+=diffuseColor.rgb*vec3(.09,.105,.125)*sky90;
   ` + at,
    )
  if (sh.uniforms.uPP || sh.uniforms.cvBand) {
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

function ground(sh, s, land) {
  sh.uniforms.contacts90 = land.contacts
  sh.uniforms.hearth90 = land.hearth
  return (
    'uniform vec3 contacts90[4],hearth90;\n' +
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
     float near90=1.-smoothstep(7.,19.,distance(cameraPosition,vWp));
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
  if (u.sd)
    return s
      .replace(
        'vec2 uv79=vP.xz/(h+.12)*vec2(.055,.033);',
        `
    vec2 uv79=vP.xz/(h+.105)*vec2(.034,.025);`,
      )
      .replace(
        'c=sRGBToLinear(vec4(c,1.)).rgb;',
        `
    float detail83=texture2D(skyNoise,uv79*6.7+.37).r;
    float vapor83=cloud+(detail83-.67)*.14;
    float cover83=smoothstep(.672,.738,vapor83)*smoothstep(.008,.145,h);
    float sun83=pow(max(0.,dot(vP,sd)),6.);
    vec3 blue83=mix(vec3(.75,.85,.94),vec3(.105,.385,.714),smoothstep(.0,.69,pow(h,.69)));
    vec3 cloud83=mix(vec3(.67,.76,.84),vec3(1.,.985,.944),smoothstep(.65,.78,vapor83+.027*sun83));
    c=mix(blue83,cloud83,cover83);
    c=sRGBToLinear(vec4(c,1.)).rgb;`,
      )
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
     transformed.y*=.83+.29*sway90;
     float hh=transformed.y*transformed.y*2.7;
     vec2 breeze83=vec2(.16,.074)*gust83*hh;
     // 草簇有各自的旋轉，將同一世界風向轉回葉片空間。
     transformed.xz+=breeze83*mat2(instanceMatrix[0].xz,instanceMatrix[2].xz);
    `,
    )
  }
  return s
}
