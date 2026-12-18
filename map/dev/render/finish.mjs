import { riverMirror, mirrorShader } from './river_mirror.mjs'
export { mirrorShader }

// 只處理 3D 場景。共用一次多重採樣與深度解析，介面仍直接由網頁繪製。
// 相反方向成對取樣，斜坡本身的深度差不應產生暗紋。
const fragmentShader = `
uniform sampler2D image;
// 斜面相鄰像素的深度差小，低精度取樣會把石板量化成一排排暗紋。
uniform highp sampler2D depth;
uniform vec2 pixel,clipRange;
uniform float extra;
varying vec2 coord;
float eye(vec2 p){
 float z=texture2D(depth,p).x;
 return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
}
float cavity(vec2 off,float z){
 float a=z-eye(coord+off),b=z-eye(coord-off);
 float tolerance=.012+.002*z;
 return smoothstep(tolerance,4.*tolerance,a+b)*(1.-smoothstep(.16,.75,max(abs(a),abs(b))));
}
void main(){
 vec3 c=texture2D(image,coord).rgb;
 vec2 h=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
 vec3 avg=.25*(texture2D(image,coord+h).rgb+texture2D(image,coord-h).rgb+
               texture2D(image,coord+v).rgb+texture2D(image,coord-v).rgb);
 vec3 fine=clamp(c-avg,vec3(-.08),vec3(.08));
 float z=eye(coord);
 float r=clamp(.088/(pixel.y*z),1.5,10.);
 float occ=cavity(h*r,z)+cavity(v*r,z)+cavity((h+v)*r*.707,z)+cavity((h-v)*r*.707,z);
 // 大半徑補桌腳、樹根與牆角，僅近場多讀深度。
 if(z<28.){
  occ+=.65*(cavity((h+2.*v)*r,z)+cavity((2.*h-v)*r,z));
 }
 if(extra>.5){
  occ+=cavity((h*2.+v)*r*.22,z)+cavity((h-v*2.)*r*.22,z)+cavity((h*2.-v)*r*.22,z)+cavity((h+v*2.)*r*.22,z);
  vec3 bloom=vec3(0.);
  for(int i=0;i<8;i++){
   float a=float(i)*2.39996;
   vec2 d=vec2(cos(a),sin(a))*pixel*(2.+float(i)*.85);
   bloom+=max(vec3(0.),texture2D(image,coord+d).rgb-.84);
  }
  c+=.067*bloom*(1.-c);
 }
 // 保護輪廓與細葉，不在深色剪影周圍疊白邊。只調整場景，保留天空色。
 float geometry=1.-smoothstep(180.,480.,z);
 float contrast=1.-smoothstep(.04,.14,length(c-avg));
 c+=fine*contrast*(.22+.075*extra)*geometry;
 c*=1.-min(.24,(.055-.019*extra)*occ)*(1.-smoothstep(16.,36.,z));
 float y=dot(c,vec3(.2126,.7152,.0722));
 vec3 split=mix(vec3(.89,.96,1.07),vec3(1.045,1.014,.975),smoothstep(.12,.78,y));
 vec3 film=mix(vec3(y),c,.94)*split;
 film+=.19*film*(1.-film)*(film-.48);
 gl_FragColor=vec4(clamp(mix(c,film,geometry),0.,1.),1.);
}`
export function finishPass(T, renderer, water, waters) {
  const mirror = riverMirror(T, renderer, water, waters)
  const size = new T.Vector2(),
    camera = new T.Camera(),
    stage = new T.Scene()
  const uniforms = {
    image: { value: null },
    depth: { value: null },
    pixel: { value: new T.Vector2() },
    clipRange: { value: new T.Vector2() },
    extra: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  stage.add(quad)
  const gl = renderer.getContext()
  const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  let target = null
  function release() {
    if (!target) return
    mirror.release()
    target.dispose()
    uniforms.image.value = uniforms.depth.value = target = null
  }
  function draw(scene, view, q) {
    renderer.getDrawingBufferSize(size)
    const w = size.x,
      h = size.y,
      caps = renderer.capabilities
    if (!caps.isWebGL2 || !caps.maxSamples || !w || !h || Math.max(w, h) > limit) {
      release()
      return renderer.render(scene, view)
    }
    if (
      !target ||
      w !== target.width ||
      h !== target.height ||
      target.texture.encoding !== renderer.outputEncoding
    ) {
      release()
      target = new T.WebGLMultisampleRenderTarget(w, h, {
        depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType),
        encoding: renderer.outputEncoding,
      })
      target.samples = Math.min(4, caps.maxSamples)
      uniforms.image.value = target.texture
      uniforms.depth.value = target.depthTexture
      uniforms.pixel.value.set(1 / w, 1 / h)
    }
    uniforms.clipRange.value.set(view.near, view.far)
    uniforms.extra.value = q === 'extreme' ? 1 : 0
    mirror.begin(target, view, uniforms.extra.value)
    const reset = renderer.info.autoReset
    renderer.setRenderTarget(target)
    try {
      renderer.render(scene, view)
    } finally {
      renderer.setRenderTarget(null)
    }
    renderer.info.autoReset = false
    try {
      renderer.render(stage, camera)
    } finally {
      renderer.info.autoReset = reset
    }
  }
  return { draw, release }
}
