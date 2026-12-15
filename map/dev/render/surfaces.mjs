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

function ground(s) {
  return (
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
    `,
      )
      .replace('0.82*tone,vAw.x', '0.82*tone,wt83.x')
      .replace('0.80*tone,vAw.w', '0.80*tone,wt83.y')
      .replace('sp.r+nz*.32);', 'sp.r+nz*.32+edge83);path83=max(path83,rw);')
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
    c*=1.+path83*(.03-cracks83*.35);
    c=mix(c,vec3(.075,.116,.09),.21*vAw.y*smoothstep(.32,.61,nLo));
    vec3 dh=vWp-hero79;`,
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
    vec3 tint83=mix(vec3(.16,.62,.47),vec3(.006,.086,.154),smoothstep(.16,2.45,dep));
    vec3 bankColor=mix(vec3(.16,.115,.067),vec3(.033,.114,.071),smoothstep(.31,.74,l1));
    vec3 mirror83=mix(sky79,bankColor,bank83);
    col=mix(col*.71,tint83*(.61+.72*l1),.72);
    col=mix(col,mirror83,clamp(.075+.68*F+.26*bank83,0.,.88));
    `,
    )
    .replace(
      'float crest=dist-',
      `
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

export function surfaces(sh, s) {
  const u = sh.uniforms
  if (u.tGr) return ground(s)
  if (u.tW) return water(s)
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
      'float hh=transformed.y;',
      `
     float gust83=sin(dot(ip.xz,vec2(.32,.17))-uT*1.94)+.47*cos(ip.x*.92-ip.z*.61-uT*3.1);
     float hh=transformed.y*transformed.y*2.7;
     vec2 breeze83=vec2(.16,.074)*gust83*hh;
     // 草簇有各自的旋轉，將同一世界風向轉回葉片空間。
     transformed.xz+=breeze83*mat2(instanceMatrix[0].xz,instanceMatrix[2].xz);
    `,
    )
  }
  return s
}
