// three r128。A 完整沿用原版，其他方案直接在既有材質輸出，不另建畫面緩衝。
const tone = '#include <tonemapping_fragment>'
const encode = '#include <encodings_fragment>'
const fog = '#include <fog_fragment>'
const grade = `
{
 vec3 c=gl_FragColor.rgb;
 float y=dot(c,vec3(.2126,.7152,.0722));
 vec3 split=mix(vec3(.937,1.002,1.095),vec3(1.075,1.014,.923),smoothstep(.19,.8,y));
 vec2 q=gl_FragCoord.xy*lookInvSize*2.-1.;
 c=mix(vec3(y),c,1.035);
 gl_FragColor.rgb=clamp(c*split*(1.-.098*smoothstep(.31,1.91,dot(q,q))),0.,1.);
}
`

function compile(T, m, sh, graded, inv) {
  let s = sh.fragmentShader
  let horizon = ''
  const terrain = !!sh.uniforms.tGr
  if (m.isShaderMaterial) {
    // 自訂材質手動取樣，不會經過 r128 的 mapTexelToLinear。
    const u = sh.uniforms
    if (u.tW) {
      // 波紋、泡沫遮罩與水深仍是資料。水色進入線性空間後才加反射、日光和泡沫。
      s = s
        .replace(
          'vec3 V=normalize(cameraPosition-vW);',
          'col=sRGBToLinear(vec4(col,1.)).rgb; vec3 V=normalize(cameraPosition-vW);',
        )
        .replace('vec3(.80,.89,.95)', 'sRGBToLinear(vec4(.80,.89,.95,1.)).rgb')
        .replace('vec3(.96,.98,1.)', 'sRGBToLinear(vec4(.96,.98,1.,1.)).rgb')
    } else if (u.sd) {
      // 天空漸層是手繪色，太陽是額外的發光量。
      s = s
        .replace('c+=vec3(1.,.9,.7)', 'c=sRGBToLinear(vec4(c,1.)).rgb;c+=vec3(1.,.9,.7)')
        .replace('if(vP.y<0.)c=vec3(.81,.88,.92);', 'if(vP.y<0.)c=sRGBToLinear(vec4(.81,.88,.92,1.)).rgb;')
    } else if (u.fogK) {
      s = s.replace('mix(c.rgb,hz,fogK)', 'mix(sRGBToLinear(c).rgb,sRGBToLinear(vec4(hz,1.)).rgb,fogK)')
    } else if (u.atlas) {
      // T25 先還原預乘 alpha，再解碼，最後乘每棵樹的明暗倍率。
      s = s.replace(/t\.rgb\s*\/\s*t\.a\s*\*\s*tint/, 'sRGBToLinear(vec4(t.rgb/t.a,1.)).rgb*tint')
    } else return
    s = s.replace(fog, '')
    const i = s.lastIndexOf('}')
    s = s.slice(0, i) + '\n' + tone + '\n' + encode + '\n}'
  } else {
    if (!s.includes(tone)) return
    // 創角材質的 ccSRGB 已手動輸出，B～D 統一交給 renderer，不能再套第二次。
    s = s.replace(/gl_FragColor\s*=\s*LinearTosRGB\(\s*gl_FragColor\s*\);/, encode)
    if (terrain) {
      // 區域筆觸、地表權重和顏色比值是美術混色，完成後一次轉入線性照明。
      s = s.replace(
        'diffuseColor.rgb=mix(c,vColor,uZone*0.8);',
        'diffuseColor.rgb=sRGBToLinear(vec4(mix(c,vColor,uZone*0.8),1.)).rgb;',
      )
    } else if (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial) {
      // 草、頂點色與舊版十六進位常數使用顯示色。已貼圖的 instanceColor 則是明暗倍率。
      if (!m.map)
        s = s.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor=sRGBToLinear(diffuseColor);',
        )
      else s = s.replace('vec4( diffuse, opacity )', 'sRGBToLinear(vec4(diffuse,opacity))')
      // triMat 取代了內建的 map_fragment。
      s = s.replace('diffuseColor*=tx;', 'diffuseColor*=sRGBToLinear(tx);')
    }
    // 地圖外層山腳即使關霧也要接上天空。
    const edge = 'gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,smoothstep(1300.,1950.,length(vXZ)));'
    if (s.includes(edge)) horizon = edge.replace(',hz,', ',sRGBToLinear(vec4(hz,1.)).rgb,') + '\n'
    s = s.replace(fog, '').replace(edge, '')
  }
  // 霧色和天空共用一條線性混合、ACES、輸出管線，調色在色調映射之後。
  const linearFog = m.fog
    ? T.ShaderChunk.fog_fragment
        .replace('fogColor,', 'sRGBToLinear(vec4(fogColor,1.)).rgb,')
        // 原本直接混顯示色。改為線性後降低中距白霧，保留遠端遮蔽。
        .replace('fogFactor );', 'fogFactor*mix(.42,1.,fogFactor) );')
    : ''
  if (graded) {
    sh.uniforms.lookInvSize = inv
    s = 'uniform vec2 lookInvSize;\n' + s
  }
  sh.fragmentShader = s.replace(tone, horizon + linearFog + '\n' + tone + '\n' + (graded ? grade : ''))
}

export function createLook(
  T,
  renderer,
  scene,
  sun = scene.children.find((o) => o.isDirectionalLight && o.castShadow),
) {
  const hemi = scene.children.find((o) => o.isHemisphereLight)
  if (!sun || !hemi || T.REVISION !== '128') throw Error('需要 r128、太陽與半球光')
  const orig = {
    sky: hemi.color.clone(),
    ground: hemi.groundColor.clone(),
    power: hemi.intensity,
    direct: sun.intensity,
    encoding: renderer.outputEncoding,
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
  }
  const mats = new Map(),
    maps = new Map(),
    inv = { value: new T.Vector2() }
  const draw = renderer.renderBufferDirect,
    before = scene.onBeforeRender
  let mode = 'A'
  function tag(t) {
    if (!t?.isTexture || t.encoding === T.sRGBEncoding) return
    if (!maps.has(t)) {
      maps.set(t, t.encoding)
      t.addEventListener('dispose', forgetTexture)
    }
    t.encoding = T.sRGBEncoding
  }
  function forgetTexture() {
    this.encoding = maps.get(this)
    maps.delete(this)
    this.removeEventListener('dispose', forgetTexture)
  }
  function forgetMaterial() {
    this.removeEventListener('dispose', forgetMaterial)
    mats.delete(this)
    this.needsUpdate = true
  }
  function prepare(m) {
    const u = m.uniforms
    if (m.isShaderMaterial && !u.sd && !u.fogK && !u.tW && !u.atlas) return
    tag(m.map)
    tag(m.emissiveMap)
    if (u) {
      tag(u.atlas?.value)
      tag(u.tW?.value)
      if (u.fogK) tag(u.map?.value)
    }
    const rec = { hook: m.onBeforeCompile, key: m.customProgramCacheKey, map: m.map, emit: m.emissiveMap }
    const id = rec.key.call(m)
    rec.lookKey = () => id + (mode === 'D' ? '|lookD' : '|lookB')
    rec.apply = function (sh, r) {
      // 地圖會在編譯時重建草的風場時鐘和地形分區開關，切方案時沿用當格狀態。
      const previous = this.userData.sh?.uniforms
      rec.hook.call(this, sh, r)
      if (previous && this.userData.sh === sh) {
        if (previous.uT && sh.uniforms.uT) sh.uniforms.uT = previous.uT
        if (previous.uZone && sh.uniforms.uZone) sh.uniforms.uZone = previous.uZone
      }
      if (sh.uniforms.tGr)
        for (const name of ['tGr', 'tDi', 'tRk', 'tCl', 'tCl2', 'tSa', 'tMu', 'tLi', 'tCo'])
          tag(sh.uniforms[name]?.value)
      compile(T, this, sh, mode === 'D', inv)
    }
    mats.set(m, rec)
    m.addEventListener('dispose', forgetMaterial)
    m.needsUpdate = true
    return rec
  }
  function start() {
    scene.onBeforeRender = function (r, s, c, target) {
      before.call(this, r, s, c, target)
      r.getDrawingBufferSize(inv.value)
      inv.value.set(1 / inv.value.x, 1 / inv.value.y)
    }
    // 僅初次送畫時處理，涵蓋非同步載入、可見性切換、合批與角色換裝。
    renderer.renderBufferDirect = function (c, s, g, m, o, group) {
      if (s !== scene || m.isMeshDepthMaterial || m.isMeshDistanceMaterial || !m.toneMapped)
        return draw.call(this, c, s, g, m, o, group)
      let rec = mats.get(m)
      if (
        !rec ||
        m.onBeforeCompile !== rec.hook ||
        m.customProgramCacheKey !== rec.key ||
        m.map !== rec.map ||
        m.emissiveMap !== rec.emit
      )
        rec = prepare(m)
      if (!rec) return draw.call(this, c, s, g, m, o, group)
      // r128 重用著色程式時可能保留上一方案的 uniform 表（尤其 D → A → D）。
      if (mode === 'D' && rec.version !== m.version) {
        const u = renderer.properties.get(m).uniforms
        if (u) u.lookInvSize = inv
        rec.version = m.version
      }
      // 只在這一次 draw 內包裝，避免換裝或 T25 切畫質時把舊掛鉤帶回來。
      m.onBeforeCompile = rec.apply
      m.customProgramCacheKey = rec.lookKey
      try {
        return draw.call(this, c, s, g, m, o, group)
      } finally {
        m.onBeforeCompile = rec.hook
        m.customProgramCacheKey = rec.key
      }
    }
  }
  function set(next) {
    if (!['A', 'B', 'C', 'D'].includes(next)) throw RangeError('畫面方案須為 A、B、C 或 D')
    if (next === mode) return
    const old = mode
    mode = next
    if (mode === 'A') {
      renderer.renderBufferDirect = draw
      scene.onBeforeRender = before
      for (const m of mats.keys()) forgetMaterial.call(m)
      for (const t of maps.keys()) forgetTexture.call(t)
      renderer.outputEncoding = orig.encoding
      renderer.toneMapping = orig.tone
      renderer.toneMappingExposure = orig.exposure
      hemi.color.copy(orig.sky)
      hemi.groundColor.copy(orig.ground)
      hemi.intensity = orig.power
      sun.intensity = orig.direct
      return
    }
    if (old === 'A') start()
    const soft = mode !== 'B'
    renderer.outputEncoding = T.sRGBEncoding
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.89
    hemi.intensity = soft ? 0.76 : 0.65
    hemi.color.setHex(soft ? 0xcaddff : 0xdfeeff)
    hemi.groundColor.setHex(soft ? 0x777688 : 0x5a4a34)
    sun.intensity = soft ? 0.78 : 0.9
    if (old === 'D' || mode === 'D') for (const m of mats.keys()) m.needsUpdate = true
  }
  return {
    set,
    get mode() {
      return mode
    },
    dispose() {
      set('A')
    },
  }
}
