"use strict";
/* ================= 体表と骨格 ================= */
function lathe(prof, NR, MR) {                    // prof: [y, 左右半径, 前後半径]
  const vp = new Float32Array((NR * MR + 2) * 3);
  const idx = [];
  for (let i = 0; i < NR; i++) {
    const t = i / (NR - 1) * (prof.length - 1);
    const y = cr1(prof.map(q => q[0]), t), a = cr1(prof.map(q => q[1]), t), b = cr1(prof.map(q => q[2]), t);
    for (let j = 0; j < MR; j++) {
      const th = j / MR * Math.PI * 2, k = (i * MR + j) * 3;
      vp[k] = a * Math.cos(th); vp[k + 1] = y; vp[k + 2] = b * Math.sin(th);
    }
  }
  const cTop = NR * MR, cBot = NR * MR + 1;
  vp[cTop * 3] = 0; vp[cTop * 3 + 1] = prof[0][0] + 1.2; vp[cTop * 3 + 2] = 0;
  vp[cBot * 3] = 0; vp[cBot * 3 + 1] = prof[prof.length - 1][0] - 1.2; vp[cBot * 3 + 2] = 0;
  for (let i = 0; i < NR - 1; i++) for (let j = 0; j < MR; j++) {
    const j2 = (j + 1) % MR, A = i * MR + j, B = i * MR + j2, C = (i + 1) * MR + j2, D = (i + 1) * MR + j;
    idx.push(A, C, B, A, D, C);
  }
  for (let j = 0; j < MR; j++) { const j2 = (j + 1) % MR; idx.push(cTop, j, j2); idx.push(cBot, (NR - 1) * MR + j2, (NR - 1) * MR + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(vp, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const SIMPLE_VERT = `
varying vec3 vN; varying vec3 vVd; varying vec3 vL;
void main(){
  vL = position;
  vec4 wp = modelMatrix * vec4(position,1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vVd = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// 体表と骨の頂点：寝返りの途中、肩が先に回り腰が遅れてついてくる「ねじれ」を足す（sim.js の applyRollFeel が uTw を決める）。
// メッシュの y（頭側）に沿って、胃の高さ（uTw.y）からの距離に比例して体軸のまわりに回す（肩・腰より先は同じ角度）。vL（肺野の判定に使う）はもとの位置のまま
// 腕：体を横や腹臥位に向けるときは両腕を頭の上へ挙げる（万歳。sim.js の armAngle が角度 uArm.z を決める）。
// 腕の頂点（aArm ＝ 腕らしさ 0〜1）を、肩の高さ・奥行き（uArm.x, uArm.y）を通る左右の軸のまわりに前から上へ回す
const uTw = { value: new THREE.Vector3(0, 0, 25) };   // x：長さあたりのねじれ、y：胃の高さ、z：ねじれが増えるのはここまで（肩・腰。メッシュの長さ）
const uArm = { value: new THREE.Vector3(0, 0, 0) };
const uTbl = { value: new THREE.Vector4(0, 1, 0, -1e6) };   // 天板の面（世界の座標。法線と距離）。腕のうち天板より下になる所は描かない（sim.js の updateTblPlane）
const uArm2 = { value: new THREE.Vector3(0, 17, 0.3) };   // x：胴の真ん中、y：肩の関節までの横の距離、z：挙げきったときに内へ寄せる角度（ARM から入れる）
const BODY_VERT = `
uniform vec3 uTw; uniform vec3 uArm; uniform vec3 uArm2;
attribute float aArm; attribute float aArmC;
varying vec3 vN; varying vec3 vVd; varying vec3 vL; varying float vArmC; varying vec3 vWp;
void main(){
  vL = position; vArmC = aArmC;
  vec3 q = position, qn = normal;
  if (aArm > 0.0) {
    float g = uArm.z * aArm, cg = cos(g), sg = sin(g), dy = q.y - uArm.x, dz = q.z - uArm.y;
    q.y = uArm.x + dy*cg + dz*sg; q.z = uArm.y - dy*sg + dz*cg;
    qn = vec3(qn.x, qn.y*cg + qn.z*sg, -qn.y*sg + qn.z*cg);
    // 挙げるにつれて腕を体の軸へ寄せる（肩の関節を通る前後の軸のまわり。挙げた腕が外へ開いて天板に当たらないように）
    float sd = position.x < uArm2.x ? -1.0 : 1.0, ad = uArm2.z * g / 3.14159265, ca = cos(ad), sa = sin(ad);
    float ex = q.x - (uArm2.x + sd*uArm2.y), ey = q.y - uArm.x;
    q.x = uArm2.x + sd*uArm2.y + ex*ca - sd*ey*sa; q.y = uArm.x + sd*ex*sa + ey*ca;
    qn = vec3(qn.x*ca - sd*qn.y*sa, sd*qn.x*sa + qn.y*ca, qn.z);
  }
  float a = uTw.x * clamp(q.y - uTw.y, -uTw.z, uTw.z), c = cos(a), s = sin(a);   // 肩より上・腰より下は肩・腰と同じだけ回る
  vec3 p = vec3(c*q.x + s*q.z, q.y, -s*q.x + c*q.z);
  vec3 nn = vec3(c*qn.x + s*qn.z, qn.y, -s*qn.x + c*qn.z);
  vec4 wp = modelMatrix * vec4(p,1.0); vWp = wp.xyz;
  vN = normalize(mat3(modelMatrix) * nn);
  vVd = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// 腕を挙げている間は、腕と腰をつなぐ三角形（境目の値が 0〜1 の間）を描かない（引き伸ばされた膜になるため）
function bodyVert(m) {
  m.vertexShader = BODY_VERT; m.uniforms.uTw = uTw; m.uniforms.uArm = uArm; m.uniforms.uArm2 = uArm2; m.uniforms.uTbl = uTbl;
  m.fragmentShader = m.fragmentShader.replace('void main(){', 'varying float vArmC; varying vec3 vWp; uniform vec3 uArm; uniform vec4 uTbl;\n      void main(){\n        if (uArm.z > 0.03 && vArmC > 0.02 && vArmC < 0.98) discard;\n        if (vArmC > 0.5 && dot(vWp, uTbl.xyz) < uTbl.w) discard;');
  return m;
}
function litMat(color, opacity, baseA, rimA) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uO: { value: opacity },
                uA: { value: new THREE.Vector2(baseA === undefined ? 0.34 : baseA, rimA === undefined ? 1.25 : rimA) },
                uR: { value: new THREE.Color(0.36, 0.50, 0.60) } },   // ふちの光の色（ライトでは暗くする。setTheme3D）
    vertexShader: SIMPLE_VERT,
    fragmentShader: `uniform vec3 uC; uniform float uO; uniform vec2 uA; uniform vec3 uR;
      varying vec3 vN; varying vec3 vVd; varying vec3 vL;
      void main(){
        vec3 n = normalize(vN);
        float l1 = max(dot(n, normalize(vec3(0.42,0.80,0.62))),0.0);
        float l2 = max(dot(n, normalize(vec3(-0.70,0.10,-0.45))),0.0);
        float fr = pow(1.0 - abs(dot(n, normalize(vVd))), 2.4);
        vec3 col = uC * (0.34 + 0.62*l1 + 0.22*l2) + uR*fr*0.7;
        gl_FragColor = vec4(col, clamp(uO * (uA.x + uA.y*fr), 0.0, 1.0));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
}
function xrayMat(density, bone, edgeCap, dia) {   // dia：横隔膜の高さ（メッシュの座標の y）。これより頭側は肺野
  return new THREE.ShaderMaterial({
    uniforms: { uD: { value: density }, uBone: { value: bone ? 1 : 0 }, uE: { value: edgeCap || 5.0 }, uDia: { value: dia === undefined ? 13.5 : dia } },
    vertexShader: SIMPLE_VERT,
    fragmentShader: `uniform float uD; uniform float uBone; uniform float uE; uniform float uDia;
      varying vec3 vN; varying vec3 vVd; varying vec3 vL;
      void main(){
        vec3 n = normalize(vN);
        float edge = clamp(1.0/max(abs(dot(n, normalize(vVd))),0.16), 1.0, uE);
        float d = uD * edge;
        // 横隔膜より頭側は肺野なので軟部組織の濃度を落とす
        if(uBone < 0.5){ float dia = uDia - 0.05*vL.x*vL.x; d *= mix(1.0, 0.18, smoothstep(dia-1.5, dia+2.0, vL.y)); }
        // 腕（体表のうち腕の部分）は薄くする（2026-11-18）。腕は胴より細いのに、表と裏の面を足す描き方では胴と同じ濃さの面が 2 枚増え、
        // 斜位で胴のわきに重なると白い太い帯になっていた（背臥位第1斜位など）。本の像には腕は写っていない。bodyVert が vArmC を足す
        if(uBone < 0.5) d *= mix(1.0, 0.3, step(0.5, vArmC));
        gl_FragColor = vec4(vec3(0.90,0.93,1.0) * d, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
}

/* ================= シーン ================= */
const stage = document.getElementById('stage');
const canvas = document.getElementById('gl');
const small = matchMedia('(max-width:900px)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: canvas, antialias: !small, alpha: false, preserveDrawingBuffer: false,
    powerPreference: 'default', failIfMajorPerformanceCaveat: false
  });
} catch (e) {
  showFail('WebGL を初期化できませんでした。' + (e && e.message ? e.message : ''));
  throw e;
}
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); showFail('WebGL のコンテキストが失われました。ページを開き直してください。');
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // r128 と同じく、描いた色をそのまま出す
{ // 端末の素性を控えておく（うまく描けないときの切り分け用）。以前は画面の「表示と操作」の末尾に出していたが、
  // 利用者には要らないので、ブラウザの開発者ツールのコンソールにだけ出す
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  console.info('GPU:',
    (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) +
    ' / ' + gl.getParameter(gl.VERSION) +
    ' / frag highp ' + (hp && hp.precision > 0 ? 'あり' : 'なし') +
    ' / ' + renderer.capabilities.precision + ' / AA ' + (small ? 'off' : 'on'));
}
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
const xcam = new THREE.PerspectiveCamera(10, 1, 1, 500);   // 透視像のカメラ：X 線管の焦点に置く（遠近法。2026-11-10。前は平行な投影だった）
const tiltGroup = new THREE.Group(); scene.add(tiltGroup);       // 撮影台（起倒する）
const bodyGroup = new THREE.Group(); tiltGroup.add(bodyGroup);   // 台の上の患者（体軸回転する）
const anatGroup = new THREE.Group(); bodyGroup.add(anatGroup);   // 体表・骨格（解剖座標）
const BODY_SCALE = 1.2;          // 胃と体の模型を実寸（身長およそ 170 cm）に合わせる倍率（DIMENSIONS.md）
bodyGroup.scale.setScalar(BODY_SCALE);
tiltGroup.add(xcam);                                             // 管球・受像器も台に固定

const geom = new THREE.BufferGeometry();
geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
geom.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
geom.setAttribute('aLevel', new THREE.BufferAttribute(aLevel, 1));
geom.setAttribute('aWet', new THREE.BufferAttribute(aWet, 1));
geom.setAttribute('aFilm', new THREE.BufferAttribute(aFilm, 1));
geom.setAttribute('aRug', new THREE.BufferAttribute(aRug, 3));
geom.setAttribute('aThick', new THREE.BufferAttribute(aThick, 1));
geom.setAttribute('aOne', new THREE.BufferAttribute(aOne, 1));
geom.setIndex(new THREE.BufferAttribute(indices, 1));

const VERT = `
attribute float aLevel; attribute float aWet; attribute vec3 aRug; attribute float aThick; attribute float aFilm; attribute float aOne; varying float vOne;
uniform vec3 uUp;
varying float vH; varying float vLevel; varying float vWet; varying vec3 vR;
varying vec3 vNL; varying vec3 vNW; varying vec3 vVd; varying float vThick; varying float vFilm;
void main(){
  vH = dot(position, uUp); vLevel = aLevel; vWet = aWet; vNL = normal; vR = aRug; vThick = aThick; vFilm = aFilm; vOne = aOne;
  vec4 wp = modelMatrix * vec4(position,1.0);
  vNW = normalize(mat3(modelMatrix) * normal);
  vVd = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const RUGAE = `
// ひだ（皺襞）の間の溝：1 ＝ 溝の真ん中（バリウムがたまる）。r.x ＝ 胃の長さ方向（0〜1）、r.y ＝ 周り方向（0〜1）。
// ひだは胃の長さ方向に、ほぼ平行に少し波打って走る（虎の巻 pp.91-96 の二重造影像を見て合わせた。本数・幅は目で合わせた仮の値）
float foldGroove(vec3 r){
  // 2026-11-10：教科書・国試の像に合わせ、ひだを細く・多く（周りに 28 本）・まっすぐ（波打ちを小さく）した
  float a = r.y*28.0 + 0.10*sin(r.x*6.2831*3.0 + r.y*12.0) + 0.05*sin(r.x*6.2831*7.0 + r.y*31.0);
  return pow(0.5 + 0.5*cos(6.2831*a), 10.0);
}
// 胃小区（粘膜の細かい網目）：網目の溝にバリウムが入り、二重造影で細かい網目に写る（同じ本の背臥位・腹臥位第一斜位の像を見て合わせた）。
// 大きさは目で合わせた仮の値（長さ方向 90 個 × 周り 120 個）
vec2 hash2(vec2 p){ p = vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
float areaNet(vec3 r){
  vec2 uv = vec2(r.x*90.0, r.y*120.0), ip = floor(uv), fp = fract(uv);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), o = hash2(ip + g);
    float d = length(g + o - fp);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  // 網目が画面の画素より細かいとき（引いて見ているとき）は、ちらつくので薄くする
  float px = length(fwidth(uv));
  return (1.0 - smoothstep(0.03, 0.14, d2 - d1)) * (1.0 - smoothstep(0.12, 0.35, px));
}
float rugae(vec3 r, float on){
  return mix(1.0, 0.30 + 1.55*foldGroove(r), r.z * on);
}`;

const FRAG_SOLID = `
uniform vec3 uUp; uniform float uFlip; uniform float uRug; uniform vec3 uRimS; uniform float uMucA;
varying float vH; varying float vLevel; varying float vWet; varying vec3 vR;
varying vec3 vNL; varying vec3 vNW; varying vec3 vVd;
${RUGAE}
void main(){
  vec3 n = normalize(vNW) * uFlip;
  vec3 nl = normalize(vNL) * uFlip;
  float below = step(vH, vLevel);
  float down = clamp(-dot(nl, uUp), 0.0, 1.0);
  float coat = smoothstep(0.12, 0.55, vWet);
  float dbl = (1.0 - below) * coat * smoothstep(0.02, 0.22, down);
  float rg = rugae(vR, uRug);
  vec3 cBar = vec3(0.957,0.969,0.984);
  vec3 cMuc = vec3(0.760,0.400,0.428);
  vec3 cDbl = vec3(0.74,0.76,0.79) * mix(1.0, rg, 0.50);   // 二重造影：粘膜に薄く付いたバリウム（灰色）
  vec3 base = mix(cMuc, cBar, below);
  base = mix(base, cDbl, dbl);
  float l1 = max(dot(n, normalize(vec3(0.42,0.80,0.62))), 0.0);
  float l2 = max(dot(n, normalize(vec3(-0.70,0.10,-0.45))), 0.0);
  float fr = pow(1.0 - max(dot(n, normalize(vVd)), 0.0), 2.1);
  vec3 col = base * (0.30 + 0.70*l1 + 0.24*l2) + uRimS * fr * 0.55;
  float a = mix(mix(uMucA, 0.80, dbl), 0.985, below);
  a = max(a, fr * 0.48);
  gl_FragColor = vec4(col, a);
}`;

const FRAG_XRAY = `
uniform vec3 uUp; uniform float uRug; uniform float uGroove; uniform float uArea;
varying float vH; varying float vLevel; varying float vWet; varying vec3 vR;
varying vec3 vNL; varying vec3 vNW; varying vec3 vVd; varying float vThick; varying float vFilm; varying float vOne;
${RUGAE}
void main(){
  vec3 n = normalize(vNW);
  float below = step(vH, vLevel);
  float coat = smoothstep(0.10, 0.50, vWet);
  float edge = clamp(1.0 / max(abs(dot(n, normalize(vVd))), 0.20), 1.0, 4.6);
  // 溜まったバリウムの白さは、X 線が通るバリウムの厚み（vThick。sim.js の updateThickness が胃の形から求める）で決める。
  // バリウムは陽性造影剤なので、溜まった所は後ろ（骨など）が透けないほど白く写る。表と裏の面を足すと 1 を超えて真っ白になるよう 1 面 0.62。
  // 厚みは 1 − exp(−厚み/0.9) で効かせる：実寸 1 cm ほどでほぼ白く、圧迫で数 mm まで薄くなった層だけが透けて粘膜のひだが見える
  // ひだ（皺襞）の山の所は、山の高さの分だけバリウムの層が薄い（2026-11-19）。前はひだの模様を溜まりの白さに掛けていて、
  // 厚い溜まりにもひだが縞になって透けていた。厚みから山の高さを引くと、厚い溜まりではほとんど見えず、圧迫で薄くした層でだけ見える。
  // 山の高さ 0.15（模型の長さ、約 2 mm）は仮の値（高さを測った資料は見つけていない）。圧迫したときにひだが前と同じくらい見え、⑧⑨ の厚い溜まりに縞が出ない値にした
  float fold = vR.z * (1.0 - foldGroove(vR));
  float th = 1.0 - exp(-max(vThick - 0.15 * fold, 0.0) / 0.9);
  float pool = 0.62 * th;
  // 液面より上の壁：付いたバリウムの膜（vFilm ＝ 膜 1 枚の光学的な厚み。sim.js の updateWet が流れの式から求める）。
  // ひだ（皺襞）の間の溝には、膜より多くバリウムがたまる（uGroove ＝ 溝にたまる分の光学的な厚み）。膜が無ければ溝にもたまっていない。
  // X 線が膜を斜めに通るほど道のりが長く白い（edge）。
  // 白さは光学的な厚み（透過した X 線の対数）に比例させ、0〜3 を黒〜白に割り当てる（デジタル透視の表示に近いと仮定）
  float has = clamp(vFilm / 0.05, 0.0, 1.0);                 // 膜が無ければ溝にもたまっていない
  float od = (vFilm + (uGroove * foldGroove(vR) * vR.z * uRug + uArea * areaNet(vR)) * has) * edge;
  // 溜まりの白さは、その X 線が通るバリウムの厚みだけで決める（2026-11-18）。前は 1 面 0.62 を表と裏の 2 面で足して白くし、さらに面を斜めに
  // 通るほど白くしていた。背臥位の穹窿部のように X 線が溜まりの中で壁を 1 回しか通らない（もう一方は液面）所では 0.62 にしかならず、
  // 壁が X 線にまっすぐ向いた所が灰色の弧（黒い線）に見えていた。壁を 1 回しか通らない所（vOne）は 2 面分を 1 面で受け持つ
  float d = below * pool * (1.0 + vOne) + (1.0 - below) * min(od / 3.0, 1.0);
  gl_FragColor = vec4(vec3(0.93,0.955,1.0) * d, 1.0);
}`;

const uUp = { value: new THREE.Vector3(0, 1, 0) };
const uRug = { value: 1 };
const uGroove = { value: 0.5 }, uArea = { value: 0.05 };   // ひだの間の溝・胃小区の網目にたまるバリウムの光学的な厚み（sim.js の updateWet で毎回決める）
/* 胃の中のガス：ガスはまわりの組織より X 線を通すので、二重造影の胃は腹部より暗く写り、ふちと粘膜の膜だけが白い
   （虎の巻・国試の像で、胃の中 89、胃の外 157 ほどの明るさ。2026-11-10 に測った）。
   液面より上の壁（ガスに面した壁）の面ごとに、明るさを uGas だけ引く（加えた明るさから引く描き方。表と裏の壁で 2 回引かれる）。
   本来は通り道のガスの厚みに比例するが、面ごとの一定の量で近づけた（仮の値） */
const uGas = { value: 0.07 };   // 体の濃さ 0.09 と合わせて、二重造影の胃の中がおよそ 86、胃の外が 139（半臥位第2斜位で測った）
const FRAG_GASX = `
uniform float uGas;
varying float vH; varying float vLevel;
void main(){
  float gas = 1.0 - step(vH, vLevel);
  gl_FragColor = vec4(vec3(uGas * gas), 0.0);   // 不透明度は引かない（引くと画面が透けて白く見える）
}`;
const uRimS = { value: new THREE.Color(0.34, 0.46, 0.56) }, uMucA = { value: 0.17 };   // 胃のふちの光の色と、粘膜の不透明度（ライトでは変える。setTheme3D）
function solidMat(side, flip) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG_SOLID,
    uniforms: { uUp: uUp, uFlip: { value: flip }, uRug: uRug, uRimS: uRimS, uMucA: uMucA },
    transparent: true, depthWrite: false, side: side
  });
}
const matBack = solidMat(THREE.BackSide, -1), matFront = solidMat(THREE.FrontSide, 1);
const matXray = new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: FRAG_XRAY, uniforms: { uUp: uUp, uRug: uRug, uGroove: uGroove, uArea: uArea },
  transparent: true, depthWrite: false, depthTest: false,
  blending: THREE.AdditiveBlending, side: THREE.DoubleSide
});
const meshBack = new THREE.Mesh(geom, matBack); meshBack.renderOrder = 1;
const matGasX = new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: FRAG_GASX, uniforms: { uUp: uUp, uGas: uGas },
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
});
const meshGas = new THREE.Mesh(geom, matGasX); meshGas.renderOrder = 30; meshGas.visible = false;   // 透視像のときだけ（xray.js の setXray）。ほかを描いたあとに引く
const meshFront = new THREE.Mesh(geom, matFront); meshFront.renderOrder = 3;
bodyGroup.add(meshBack, meshFront, meshGas);

/* ---- バリウム液面（ニボー）---- */
const surfPos = new Float32Array(NN * 18);
const surfGeom = new THREE.BufferGeometry();
surfGeom.setAttribute('position', new THREE.BufferAttribute(surfPos, 3));
surfGeom.setDrawRange(0, 0);
const matSurf = new THREE.ShaderMaterial({
  uniforms: {},
  vertexShader: `varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0);}`,
  fragmentShader: `varying vec3 vP;
    void main(){ float g = 0.80 + 0.20*sin(vP.x*1.6)*sin(vP.z*1.6);
      gl_FragColor = vec4(vec3(0.90,0.93,0.97)*g, 0.93); }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide
});
const matSurfX = new THREE.ShaderMaterial({
  uniforms: {}, vertexShader: `void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0);}`,
  fragmentShader: `void main(){ gl_FragColor = vec4(vec3(0.93,0.955,1.0)*0.10, 1.0); }`,
  transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
});
const meshSurf = new THREE.Mesh(surfGeom, matSurf); meshSurf.renderOrder = 2;
bodyGroup.add(meshSurf);

/* ---- 飲んでいる間、噴門から胃の壁を伝って流れるバリウム（壁に沿った細い帯。sim.js の updatePour が形を決める）---- */
const POUR_MAX = 600;
const pourGeom = new THREE.BufferGeometry();
pourGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POUR_MAX * 6), 3));
{ const ix = new Uint16Array((POUR_MAX - 1) * 6);
  for (let i = 0; i < POUR_MAX - 1; i++) { const a = i * 2; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  pourGeom.setIndex(new THREE.BufferAttribute(ix, 1)); }
pourGeom.setDrawRange(0, 0);
const matPour = new THREE.MeshBasicMaterial({ color: 0xF4F7FB, transparent: true, opacity: 0.97, depthWrite: false, side: THREE.DoubleSide });
const matPourX = new THREE.ShaderMaterial({
  uniforms: {}, vertexShader: `void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0);}`,
  fragmentShader: `void main(){ gl_FragColor = vec4(vec3(0.93,0.955,1.0)*0.30, 1.0); }`,
  transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
});
const pourMesh = new THREE.Mesh(pourGeom, matPour);
pourMesh.renderOrder = 2; pourMesh.visible = false; pourMesh.frustumCulled = false;
bodyGroup.add(pourMesh);


/* ---- 患者の体表と骨（BodyParts3D。js/anatomy-data.js、tools/build_anatomy.py で作る）----
   BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International
   座標は bodyGroup と同じ（胃の中心が原点、x = 左、y = 頭側、z = 腹側、単位は実寸 cm / BODY_SCALE） */
function bp3dGeom(d) {
  const q = new Uint16Array(Uint8Array.from(atob(d.pos), ch => ch.charCodeAt(0)).buffer);
  const pos = new Float32Array(d.n * 3);
  for (let i = 0; i < d.n * 3; i++) pos[i] = d.lo[i % 3] + q[i] * d.s[i % 3];
  const ib = Uint8Array.from(atob(d.idx), ch => ch.charCodeAt(0)).buffer;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(d.i32 ? new Uint32Array(ib) : new Uint16Array(ib), 1));
  g.computeVertexNormals();
  return g;
}
const matSkin = bodyVert(litMat(0xB8CBD8, 0.30, 0.07, 1.9)), matSkinX = bodyVert(xrayMat(0.09, false, 1.2, BP3D.meta.dia));   /* 2026-11-18：ふちの強調 3.2 → 1.2。体の表面のふちが白い線になっていた。体は中身の詰まった塊なので、本物は端ほど薄くなり白いふちは出ない */   // 体（軟部組織）の濃さ。2026-11-10 に 0.042 から上げた（本・国試の像の腹部の明るさに合わせる）
matSkin.side = THREE.FrontSide;
/* 体（体表・骨）は bodyFit に入れ、胃の型ごとに噴門が重なるよう動かす（sim.js の fitBodyToStomach） */
const bodyFit = new THREE.Group(); bodyGroup.add(bodyFit);
/* 体表の性器は教材に要らないので、周りの肌になじませて消す。
   股の前の範囲（R）で、周りの前面の肌に合わせた二次式の面より手前にある点を、隣の点の平均へ何度も寄せる（ラプラシアン平滑化）。
   R の外の点は動かさないので、性器は付け根の周りの肌をつなぐ滑らかな面になる。範囲は今の anatomy-data.js の体に合わせてある。 */
function smoothGroin(g) {
  const a = g.attributes.position.array, n = a.length / 3;
  const inR = (x, y) => x > -8 && x < 2 && y > -36.5 && y < -23.5;
  const M = Array.from({ length: 6 }, () => new Array(7).fill(0));
  for (let i = 0; i < n; i++) {
    const x = a[3 * i], y = a[3 * i + 1], z = a[3 * i + 2];
    if (x > -13 && x < 7 && y > -41 && y < -19 && z > -1 && !inR(x, y)) {
      const r = [1, x, y, x * x, x * y, y * y];
      for (let p = 0; p < 6; p++) { for (let q = 0; q < 6; q++) M[p][q] += r[p] * r[q]; M[p][6] += r[p] * z; }
    }
  }
  for (let p = 0; p < 6; p++) {
    let m = p; for (let r = p + 1; r < 6; r++) if (Math.abs(M[r][p]) > Math.abs(M[m][p])) m = r;
    [M[p], M[m]] = [M[m], M[p]];
    for (let r = 0; r < 6; r++) if (r !== p) { const f = M[r][p] / M[p][p]; for (let c = p; c < 7; c++) M[r][c] -= f * M[p][c]; }
  }
  const c = M.map((r, p) => r[6] / r[p]);
  const zf = (x, y) => c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y;
  const free = [];
  for (let i = 0; i < n; i++) if (inR(a[3 * i], a[3 * i + 1]) && a[3 * i + 2] > zf(a[3 * i], a[3 * i + 1]) - 4) free.push(i);
  const ix = g.index.array, nb = new Map(free.map(i => [i, new Set()]));
  for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) {
    const u = ix[t + k], v = ix[t + (k + 1) % 3];
    if (nb.has(u)) nb.get(u).add(v); if (nb.has(v)) nb.get(v).add(u);
  }
  const N = free.map(i => [...nb.get(i)]), tmp = new Float32Array(a.length);
  for (let it = 0; it < 400; it++) {
    tmp.set(a);
    free.forEach((i, k) => {
      let sx = 0, sy = 0, sz = 0;
      for (const j of N[k]) { sx += tmp[3 * j]; sy += tmp[3 * j + 1]; sz += tmp[3 * j + 2]; }
      const m = N[k].length; a[3 * i] = sx / m; a[3 * i + 1] = sy / m; a[3 * i + 2] = sz / m;
    });
  }
  g.computeVertexNormals();
  return g;
}
const meshSkin = new THREE.Mesh(smoothGroin(bp3dGeom(BP3D.skin)), matSkin); meshSkin.renderOrder = 6;
bodyFit.add(meshSkin);
/* 腕らしさ（体表のメッシュの座標で決める。体の形から読んだ値）：胴の真ん中 x = −3 から 13.5〜15.5 より外で、肩（y = 15〜21）より下、
   指先（y = −38 あたり）より上を腕とする（それより下は脚。太ももの外側を腕とまちがえないように）。肩の回す軸は y = 18、z = −2（仮の値） */
const ARM = { cx: -3, r0: 13.5, r1: 15.5, y0: 15, y1: 21, yl0: -42, yl1: -39, py: 18, pz: -2, sx: 17, add: 0.3 };   // sx：肩の関節の横の位置（胴の真ん中から）、add：挙げきったときに腕を内へ寄せる角度（ラジアン。体の形から読んだ値）
const armSm = (e0, e1, t) => { const u = Math.max(0, Math.min(1, (t - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };
const armCut = (x, y) => armSm(ARM.r0, ARM.r1, Math.abs(x - ARM.cx)) * armSm(ARM.yl0, ARM.yl1, y);   // 腕と胴・脚の境目（ここが 0〜1 の間の三角形は、腕と腰をつなぐ面）
const armW = (x, y) => armCut(x, y) * armSm(ARM.y1, ARM.y0, y);
{ const a = meshSkin.geometry.attributes.position, w = new Float32Array(a.count), wc = new Float32Array(a.count);
  for (let i = 0; i < a.count; i++) { w[i] = armW(a.getX(i), a.getY(i)); wc[i] = armCut(a.getX(i), a.getY(i)); }
  meshSkin.geometry.setAttribute('aArm', new THREE.BufferAttribute(w, 1));
  meshSkin.geometry.setAttribute('aArmC', new THREE.BufferAttribute(wc, 1));
  uArm.value.set(ARM.py, ARM.pz, 0); uArm2.value.set(ARM.cx, ARM.sx, ARM.add); }

/* ---- 骨格（胸郭・胸骨と脊椎だけ。目印として要るものに絞る）---- */
const boneGroup = new THREE.Group(); bodyFit.add(boneGroup);
const matBone = bodyVert(litMat(0xD6DEE6, 0.26, 0.07, 0.95)), matBoneX = bodyVert(xrayMat(0.010, true, 1.3));   // BodyParts3D の骨は面が多いので薄めに。2026-11-18 に 0.030・ふちの強調 1.8 から下げた：透視の動画のモニターでは、背骨がうっすら帯になる程度で肋骨はほとんど見えなかったため（見た目で合わせた値）
{ const m = new THREE.Mesh(bp3dGeom(BP3D.bones), matBone); m.renderOrder = 0; boneGroup.add(m); }

/* 体表が全身を覆うので、手足や頭を別に作る必要はなくなった（表示の切り替えのために箱だけ残す） */
const figureGroup = new THREE.Group(); bodyFit.add(figureGroup);

/* ---- 透視台と台座（模型）---- */
// uK：光の当たり方（周りからの光、上前からの光、後ろからの光の強さ）。部屋の壁・床・天井は配色の room で周りからの光を強くする
function solidProp(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uK: { value: new THREE.Vector3(0.30, 0.66, 0.26) } },
    vertexShader: SIMPLE_VERT,
    fragmentShader: `uniform vec3 uC;
      varying vec3 vN; varying vec3 vVd; varying vec3 vL;
      uniform vec3 uK;
      void main(){
        vec3 n = normalize(vN);
        float l1 = max(dot(n, normalize(vec3(0.42,0.80,0.62))),0.0);
        float l2 = max(dot(n, normalize(vec3(-0.70,0.10,-0.45))),0.0);
        float fr = pow(1.0 - abs(dot(n, normalize(vVd))), 3.0);
        gl_FragColor = vec4(uC * (uK.x + uK.y*l1 + uK.z*l2) + vec3(0.30,0.42,0.52)*fr*0.35, 1.0);
      }`,
    transparent: false, depthWrite: true, side: THREE.FrontSide
  });
}
const matFrame = solidProp(0x4A5C6B);
const matPad = solidProp(0x263440);
const matGear = solidProp(0x6E7F8C);
const matGrip = solidProp(0x8A9AA6);   // 握り棒
/* 手前の装置（X 線管・絞り・圧迫筒と、それを支える腕・支柱）：カメラに近づいて画面を覆うと胃が見えなくなるので、
   ふだんから少し透かし（FADE_ALPHA.base）、画面の 1/10 以上を覆ったら大きく透かす（FADE_ALPHA.cover）。
   画面の上で胃と重なり、胃より手前にある部品は、大きさによらずほとんど消す（FADE_ALPHA.front）。
   部品ごとに材質を分け、xray.js の render で毎回、部品ごとに決める */
const FADE_ALPHA = { base: 0.8, cover: 0.25, front: 0.08, from: 0.07, to: 0.10 };   // from〜to：画面に占める割合で滑らかに切り替える。front：胃の手前に重なるとき
let themeReady = false;   // setTheme3D が一度動いたら true（それより前は配色の値がまだ無い）
function fadeMat(color) {
  const m = solidProp(color);
  m.userData.base = color;   // 配色で明るくするときの元の色（setTheme3D・tintEquip）
  if (themeReady) tintEquip(m);
  m.uniforms.uA = { value: FADE_ALPHA.base };
  m.fragmentShader = m.fragmentShader.replace('uniform vec3 uC;', 'uniform vec3 uC; uniform float uA;')
    .replace('*fr*0.35, 1.0);', '*fr*0.35, uA);');
  m.transparent = true; m.depthWrite = false;
  return m;
}
let fadeParts = [];
let compCone = null, compRod = null, COMP_HOME = 0, COMP_TOP = 0;   // 圧迫筒と棒、たたんだときの高さ、棒の上端（tiltGroup の座標）
function fadePart(mesh) { mesh.renderOrder = 8; fadeParts.push(mesh); return mesh; }   // 透けるので、不透明なものの後に描く
function prop(parent, geo, mat, x, y, z, rx) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  m.renderOrder = 0; parent.add(m); return m;
}
const roomProps = new THREE.Group(); scene.add(roomProps);          // 透視室・操作室・台座（動かない）
const tableProps = new THREE.Group(); tiltGroup.add(tableProps);    // 天板・受像器・X 線管（台といっしょに傾く）
const cradle = new THREE.Group(); scene.add(cradle);                // 回転軸のまわりの受け枠（傾くが、滑らない）
const partition = new THREE.Group(); roomProps.add(partition);      // 仕切り壁・窓・操作室の机（画面でカメラが操作室側に出たら隠す）
const ROOM_Z0 = 250;                                                 // 仕切り壁の位置（z）
const wallMonitor = new THREE.Group(); roomProps.add(wallMonitor);   // 透視室の奥の壁のモニタ。一人称では窓越しに患者と重なって紛らわしいので隠す
let roomGrid = null;                                                 // 床の格子（色の切り替えで色を変える）
const DOOR = [150, 240], DOOR_H = 210;                               // 仕切り壁の扉の開口（x の範囲、高さ）

/* 透視台（tiltGroup の座標。原点 = 胃、x = 足側、y = X 線管の側（天板の法線）、z = 左右）。
   台は回転軸（支点、床から TB.pivotH）を中心に起倒する。水平のときは天板の真ん中に支点がある。
   中央から端まで 105 cm あり支点より長いので、立てるにつれて天板を長さ方向に滑らせ、床に当たらないようにする（slideFor）。 */
const TB = {
  top: 0,                 // 天板の上面（胃の中心から背中まで。体の位置から setTableToBody で決める）
  thick: 5, house: 17,    // 天板の厚さ、天板の下の受像器の箱の厚さ
  x1: 0,                  // 天板の足側の端（足の裏の 0.5 cm 先に厚さ 4 cm の足台。同上）
  w: 75,                  // 天板の幅
  len: 210,               // 天板の長さ
  foot: 25,               // 足台の高さ
  pivotY: 0,              // 回転軸の高さ（天板の上面から 13 cm 下。下で決める）
  pivotH: 67,             // 回転軸の床からの高さ（水平のとき天板の上面が床から 80 cm）
  sid: 120,               // X 線管の焦点と受像器の距離
  clear: 3                // 起倒したとき、台の一番低い点を床から離しておく距離
};
let TB_BOTTOM = 0, TB_CORNERS = [], PX0 = 0, SWEEP = [], pivotNow = 67;
let tablePx = 0;
const _tv = new THREE.Vector3();
/* 体（bodyFit）の位置 off（bodyGroup の座標）から、天板の高さと足台の位置を決める。
   tiltGroup の座標では、体の腹側（bodyGroup の z）が +y、頭側（bodyGroup の y）が −x、単位は実寸 cm（× BODY_SCALE）。 */
function setTableToBody(off) {
  TB.top = -(BP3D.meta.back + 0.3) + off.z * BODY_SCALE;      // 背中のすぐ下に天板の上面
  TB.x1 = BP3D.meta.sole - off.y * BODY_SCALE + 0.5 + 4;      // 足の裏の 0.5 cm 先に厚さ 4 cm の足台
  TB.x0 = TB.x1 - TB.len;
  TB.pivotY = TB.top - 13;
  TB_BOTTOM = TB.top - TB.thick - TB.house;
  TB_CORNERS = [[TB.x0, TB.top], [TB.x0, TB_BOTTOM], [TB.x1, TB_BOTTOM], [TB.x1, TB.top + TB.foot]];
  PX0 = (TB.x0 + TB.x1) / 2;   // 水平のときは天板の真ん中に回転軸がある
  TB.off = off.clone();
  buildTable();
}
/* その角度で、台と X 線管の全部の角（SWEEP）が床から TB.clear 以上離れるのに要る、天板の滑り（PX0 からのずれ）。
   立てる側（+）は頭側へ（px を大きく）、逆傾斜の側（−）は足側へ（px を小さく）滑らせる。滑らせなくてよいときは 0 */
function slideNeed(tiltDeg, clear) {
  const t = tiltDeg * Math.PI / 180, sn = Math.sin(t), cs = Math.cos(t);
  if (Math.abs(sn) < 1e-6) return 0;
  let d = 0;
  for (const [x, y] of SWEEP) {
    const px = x - (TB.pivotH - clear + (y - TB.pivotY) * cs) / sn;   // この角がちょうど床から clear になる px
    d = sn > 0 ? Math.max(d, px - PX0) : Math.min(d, px - PX0);
  }
  return d;
}
/* 天板の滑り：台と X 線管の一番低い点が、床から CLEAR_AT（角度）の高さになるだけ滑らせる。
   CLEAR_AT は ±90° で TB.clear（3 cm。立位で足台が床のすぐ上）、寝かせるほど大きくする（3 + 30 ×（1 − |sin|）cm）。
   床に当たる最低限（いつも 3 cm）だけ滑らせると、台の端が床をなめるように動いて見えたため。
   実機でも、起倒しながら台を長さ方向に動かす作りがある（米国特許 US4013019 の要約。原文は未確認） */
const CLEAR_AT = a => TB.clear + 30 * (1 - Math.abs(Math.sin(a * Math.PI / 180)));
/* 滑りの表（−90°〜+90°、0.5° ごと）。要る滑りに、角度 1° あたり SLIDE_RATE cm より急に変わらない上側の包絡をかぶせて、
   滑り始めや滑り終わりで急に動かないようにする（包絡は要る滑り以上なので、床からの高さは CLEAR_AT 以上のまま） */
const SLIDE_RATE = 1.0;
let SLIDE_TAB = null;
function buildSlideTab() {
  const n = 361, need = new Float64Array(n);
  for (let i = 0; i < n; i++) need[i] = slideNeed(-90 + i * 0.5, CLEAR_AT(-90 + i * 0.5));
  SLIDE_TAB = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let up = 0, dn = 0;   // 頭側（+）と足側（−）を別々に包む
    for (let j = 0; j < n; j++) {
      const r = SLIDE_RATE * Math.abs(i - j) * 0.5;
      if (need[j] > 0) up = Math.max(up, need[j] - r); else dn = Math.min(dn, need[j] + r);
    }
    SLIDE_TAB[i] = (-90 + i * 0.5) >= 0 ? up : dn;
  }
}
function slideFor(tiltDeg) {
  if (!SLIDE_TAB) return 0;
  const f = (Math.max(-90, Math.min(90, tiltDeg)) + 90) * 2, i = Math.min(359, Math.floor(f)), t = f - i;
  return SLIDE_TAB[i] * (1 - t) + SLIDE_TAB[i + 1] * t;
}
function placeTable() {
  tablePx = PX0 + slideFor(tiltCur);
  pivotNow = TB.pivotH;
  // 胃（tiltGroup の原点）の床上の位置 = 回転軸 − 回転した（回転軸の天板上の位置）
  tiltGroup.position.set(0, pivotNow, 0).sub(_tv.set(tablePx, TB.pivotY, 0).applyQuaternion(tiltGroup.quaternion));
  cradle.position.set(0, pivotNow, 0);
  cradle.quaternion.copy(tiltGroup.quaternion);
}
const pedestalPosts = [];   // 床の柱（高さは変わらない）
const matWall = solidProp(0x202C37), matFloor = solidProp(0x18222B), matCeil = solidProp(0x141C24);
const matDark = solidProp(0x0D1318), matScreen = solidProp(0x0A2230);
const matGlass = new THREE.MeshBasicMaterial({ color: 0x6FA4B8, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide });
function plane(w, h, mat, x, y, z, ry, rx) {   // 表（内側）だけ見える壁。外から見ると透ける
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, 0, 'YXZ');
  roomProps.add(m); return m;
}
let futonMesh = null;
function box(parent, w, h, d, mat, x, y, z) { return prop(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z); }
{
  /* ---- 床に立つ 2 本の柱（回転軸を支える）---- */
  for (const sz of [1, -1]) {
    pedestalPosts.push(box(roomProps, 10, TB.pivotH, 10, matFrame, 0, TB.pivotH / 2, sz * (TB.w / 2 + 14)));
    box(roomProps, 36, 3, 18, matFrame, 0, 1.5, sz * (TB.w / 2 + 14));
  }

  /* ---- 透視室（5.0 × 6.0 m、天井 2.8 m）と操作室（隣、5.0 × 3.0 m）---- */
  const H = 280, X = 250, Z0 = ROOM_Z0, Z1 = -350, ZC = 550;      // 仕切り壁は z = +250。操作室はその向こう（+z）
  const D = Math.abs(ZC - Z1), ZM = (Z1 + ZC) / 2;                     // 両室あわせた奥行き
  plane(2 * X, D, matFloor, 0, 0, ZM, 0, -Math.PI / 2);                  // 床（両室）
  plane(2 * X, D, matCeil, 0, H, ZM, 0, Math.PI / 2);                    // 天井
  plane(D, H, matWall, -X, H / 2, ZM, Math.PI / 2);                      // 左右の壁
  plane(D, H, matWall, X, H / 2, ZM, -Math.PI / 2);
  plane(2 * X, H, matWall, 0, H / 2, Z1, 0);                                // 奥の壁
  plane(2 * X, H, matWall, 0, H / 2, ZC, Math.PI);                          // 操作室の奥の壁
  const g = roomGrid = new THREE.GridHelper(500, 20, 0x2A3B4A, 0x1D2935);
  g.material.transparent = true; g.material.opacity = 0.35; g.position.set(0, 0.2, -50); roomProps.add(g);
  // 仕切り壁と鉛ガラスの窓（幅 1.2 m × 高さ 0.9 m、床から 0.9 m）
  const WX = 60, WY0 = 90, WY1 = 180, T = 15;
  box(partition, X - WX, H, T, matWall, -(X + WX) / 2, H / 2, Z0);
  // 右の壁には操作室から透視室へ入る扉の開口（幅 90 cm × 高さ 210 cm、x = DOOR[0]〜DOOR[1]）を空ける
  box(partition, DOOR[0] - WX, H, T, matWall, (DOOR[0] + WX) / 2, H / 2, Z0);
  box(partition, X - DOOR[1], H, T, matWall, (X + DOOR[1]) / 2, H / 2, Z0);
  box(partition, DOOR[1] - DOOR[0], H - DOOR_H, T, matWall, (DOOR[0] + DOOR[1]) / 2, (H + DOOR_H) / 2, Z0);
  box(partition, 2 * WX, WY0, T, matWall, 0, WY0 / 2, Z0);
  box(partition, 2 * WX, H - WY1, T, matWall, 0, (H + WY1) / 2, Z0);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2 * WX, WY1 - WY0), matGlass);
  glass.position.set(0, (WY0 + WY1) / 2, Z0); glass.renderOrder = 8; partition.add(glass);

  /* ---- 透視室のモニタ（55 インチ）、近接操作卓、操作室の遠隔操作卓 ---- */
  box(wallMonitor, 122, 69, 5, matDark, 60, 175, Z1 + 4);              // 奥の壁のモニタ
  box(wallMonitor, 116, 63, 1, matScreen, 60, 175, Z1 + 7);
  box(roomProps, 6, 100, 6, matFrame, -150, 50, 70);                   // 近接操作卓（台の頭側、窓の側）
  box(roomProps, 40, 6, 28, matFrame, -150, 102, 70);
  box(partition, 180, 6, 70, matFrame, 0, 75, Z0 + 50);                // 遠隔操作卓の机
  for (const sx of [1, -1]) box(partition, 6, 72, 60, matFrame, sx * 84, 36, Z0 + 50);
  box(partition, 30, 36, 4, matDark, -75, 100, Z0 + 30);               // 机の上のモニタ 2 台（窓の左右。窓をふさがない）
  box(partition, 30, 36, 4, matDark, 75, 100, Z0 + 30);
  box(partition, 70, 4, 26, matDark, 0, 80, Z0 + 40);                  // 操作盤
}
/* ---- 透視像をモニタに映す（xray.js の renderFluoro が毎フレーム描く）---- */
const FLUORO_W = 256, FLUORO_H = 320;
const fluoroRT = new THREE.WebGLRenderTarget(FLUORO_W, FLUORO_H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const matMonitor = new THREE.MeshBasicMaterial({ map: fluoroRT.texture });
function monitorImage(h, x, y, z) {   // 縦 h cm の透視像（縦横比 4:5）を +z 向きに貼る
  const m = new THREE.Mesh(new THREE.PlaneGeometry(h * FLUORO_W / FLUORO_H, h), matMonitor);
  m.position.set(x, y, z); return m;
}
wallMonitor.add(monitorImage(60, 60, 175, -350 + 7.6));        // 透視室の奥の壁の 55 インチ（一人称のときは隠す。xray.js の setXray）
partition.add(monitorImage(32, -75, 100, ROOM_Z0 + 32.2));      // 操作室の机の左のモニタ
/* 天板・足台・受像器・X 線管・回転軸の受け枠を作る（胃の型が変わると体の位置が変わるので作り直す） */
function buildTable() {
  for (const g of [tableProps, cradle]) while (g.children.length) {
    const m = g.children.pop(); if (m.geometry) m.geometry.dispose();
  }
  fadeParts.forEach(m => m.material.dispose()); fadeParts = [];
  /* ---- 天板・足台・受像器の箱（台といっしょに傾き、滑る）---- */
  const len = TB.x1 - TB.x0, cx = (TB.x0 + TB.x1) / 2;
  box(tableProps, len, TB.thick, TB.w, matPad, cx, TB.top - TB.thick / 2, 0);                    // 天板
  box(tableProps, len - 10, TB.house, TB.w - 6, matFrame, cx - 3, TB.top - TB.thick - TB.house / 2, 0);   // 受像器の箱
  box(tableProps, 4, TB.foot, TB.w - 10, matPad, TB.x1 - 2, TB.top + TB.foot / 2, 0);            // 足台
  for (const sz of [1, -1]) box(tableProps, len - 20, 2.5, 4, matFrame, cx, TB.top - 1, sz * (TB.w / 2 + 2));   // 側レール

  /* ---- X 線管（オーバーチューブ）。映像系は胃の位置に合わせて天板の上を動く ---- */
  const fpdY = TB.top - TB.thick - 3, fy = fpdY + TB.sid;         // 受像器の面、焦点
  box(tableProps, 47, 3, 47, matDark, 0, fpdY, 0);                 // 受像器（FPD 43 × 43 cm）
  futonMesh = box(tableProps, 20, 4, 30, matPad, 0, TB.top + 2, 0); futonMesh.visible = false;   // 圧迫フトン（腹臥位の頭低位のときだけ出す。sim.js の futonStep。大きさは仮の値）
  const tube = fadePart(prop(tableProps, new THREE.CylinderGeometry(9, 9, 34, 20), fadeMat(0x6E7F8C), 0, fy + 10, 0, Math.PI / 2));   // 管球
  tube.rotation.set(Math.PI / 2, 0, 0);
  fadePart(box(tableProps, 22, 12, 22, fadeMat(0x4A5C6B), 0, fy - 6, 0));             // 絞り
  compCone = fadePart(prop(tableProps, new THREE.CylinderGeometry(5, 5, 10, 20), fadeMat(0x6E7F8C), 0, fy - 17, 0));   // 圧迫筒（直径 10 cm）。圧迫するときは sim.js の updateCompress が動かす
  compRod = fadePart(prop(tableProps, new THREE.CylinderGeometry(1.2, 1.2, 1, 10), fadeMat(0x4A5C6B), 0, fy - 12, 0));   // 圧迫筒を押し下げる棒
  compRod.visible = false; COMP_HOME = fy - 17; COMP_TOP = fy - 6;
  const armZ = -(TB.w / 2 + 16);                                  // 支柱は窓と反対側（−z）に置く
  fadePart(box(tableProps, 10, 10, armZ, fadeMat(0x4A5C6B), 0, fy + 10, armZ / 2));   // 横の腕
  fadePart(box(tableProps, 12, fy + 15 - TB_BOTTOM, 12, fadeMat(0x4A5C6B), 0, (fy + 15 + TB_BOTTOM) / 2, armZ));   // 支柱

  /* ---- 回転軸の受け枠（傾くが滑らない）---- */
  for (const sz of [1, -1]) {
    const zr = sz * (TB.w / 2 + 6);
    box(cradle, 70, TB.house + TB.thick, 3, matFrame, 0, (TB.top - TB.pivotY) - (TB.house + TB.thick) / 2, zr);
    prop(cradle, new THREE.CylinderGeometry(6, 6, 6, 20), matGear, 0, 0, sz * (TB.w / 2 + 10), Math.PI / 2);
  }

  /* ---- 肩当てと握り棒（台といっしょに傾き、滑る）----
     体の模型（BodyParts3D）は腕を体の横に下ろした形のままなので、握り棒は手のある位置に置き、手のひらのすぐ外側で握っているように見せる。
     肩当ては、両肩のすぐ頭側に置く（頭低位で体がずり落ちないように当てる物）。位置は体表の点から、台を作り直すたびに求める */
  placeHolders();

  /* 回したときに床に近づく点：台と X 線管の部品の外接直方体の角（tiltGroup の座標の x, y） */
  SWEEP = [];
  const bb = new THREE.Box3(), v = new THREE.Vector3();
  tableProps.children.forEach(m => {
    if (!m.isMesh) return;
    m.updateMatrix(); m.geometry.computeBoundingBox(); bb.copy(m.geometry.boundingBox);
    for (let k = 0; k < 8; k++) {
      v.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrix);
      SWEEP.push([v.x, v.y]);
    }
  });
  buildSlideTab();
}
function placeHolders() {
  if (typeof qBase === 'undefined' || !TB.off) return;   // 最初の 1 回（sim.js を読む前）は体の向きがまだ無い。胃の型が決まると作り直す
  // 体表の点を台の座標に直す（背臥位・回転なしの向き）：台 = qBase ×（BODY_SCALE ×（点 ＋ bodyFit の位置））
  const a = meshSkin.geometry.attributes.position, v = new THREE.Vector3(), P = [];
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).add(TB.off).multiplyScalar(BODY_SCALE).applyQuaternion(qBase); P.push([v.x, v.y, v.z]); }
  let xh = Infinity; for (const q of P) xh = Math.min(xh, q[0]);   // 頭のてっぺん
  // 肩：頭から 15 cm より足側で、体の幅が初めて 30 cm を超える所
  let xs = xh + 25, zc = 0;
  for (let d = 15; d < 45; d += 1) {
    let z0 = Infinity, z1 = -Infinity;
    for (const q of P) if (q[0] >= xh + d && q[0] < xh + d + 1) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    if (z1 - z0 > 30) { xs = xh + d; zc = (z0 + z1) / 2; break; }
  }
  for (const sz of [-1, 1]) {   // 肩当て：厚さ 4 cm、高さ 12 cm、幅 10 cm。足側の面が肩に当たる
    box(tableProps, 4, 12, 10, matPad, xs - 2.5, TB.top + 6, zc + sz * 14);
    box(tableProps, 2, 4, 3, matFrame, xs - 5.5, TB.top + 2, zc + sz * 14);   // 天板への留め金
  }
  // 手：頭から 70〜105 cm の範囲で、左右それぞれいちばん外に出ている点のまわり
  for (const sz of [-1, 1]) {
    let ext = 0, xsum = 0, ysum = 0, n = 0;
    for (const q of P) if (q[0] > xh + 70 && q[0] < xh + 105 && q[2] * sz > ext) ext = q[2] * sz;
    for (const q of P) if (q[0] > xh + 70 && q[0] < xh + 105 && q[2] * sz > ext - 4) { xsum += q[0]; ysum += q[1]; n++; }
    if (!n) continue;
    const hx = xsum / n, hy = ysum / n, gz = sz * (ext + 1.6);   // 握り棒：手のいちばん外の点のすぐ外側
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 18, 14), matGrip);
    bar.rotation.z = Math.PI / 2; bar.position.set(hx, hy, gz); tableProps.add(bar);   // 体の長さ方向の棒
    for (const dx of [-8, 8]) {   // 棒を支える 2 本の脚（天板の上面から）
      const h = Math.max(1, hy - TB.top);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, h, 10), matFrame);
      leg.position.set(hx + dx, TB.top + h / 2, gz); tableProps.add(leg);
    }
  }
}
setTableToBody(new THREE.Vector3());   // 胃の型が決まると sim.js の fitBodyToStomach が置き直す
/* ---- 画面の色（ダーク／ライト）に合わせた 3D の色。透視像（X 線像）は本物と同じく暗いまま ---- */
const THEME3D = {
  dark:  { bg: 0x0A0F14, bgFull: 0x070B0F, wall: 0x202C37, floor: 0x18222B, ceil: 0x141C24, frame: 0x4A5C6B, pad: 0x263440, grid: [0x2A3B4A, 0x1D2935],
           skin: 0xB8CBD8, skinA: [0.07, 1.9], bone: 0xD6DEE6, boneA: [0.07, 0.95], rim: [0.36, 0.50, 0.60], stRim: [0.34, 0.46, 0.56], mucA: 0.17 },
  // ライト（2026-11-04 に 12 案を画像で見比べて決めた）：背景と部屋を中間の灰色にし、人体と骨は白く描く。
  // 背景を明るくして人体を濃く描く案は、引いた視点で人体全体が濃い影のかたまりになり、胃が埋もれた。背景をもっと明るくした案は、白い人体とバリウムが背景に溶けた
  // 2026-12-25：部屋が暗いという指摘で、壁・床・天井を明るい灰白色にし、周りからの光を強くした（room。前は壁が色の約 5 割、天井は 3 割の明るさで描かれていた）。
  // 人体の後ろはほとんど濃い天板なので、人体と胃の見え方は変わらない。部屋の外の背景（bg）も部屋に合わせて明るくした
  light: { bg: 0xC9D1D7, bgFull: 0xC9D1D7, wall: 0xD9DFE3, floor: 0xB3BDC4, ceil: 0xE8ECEF, room: [0.82, 0.20, 0.06], frame: 0x9AA8B3, pad: 0x3A4855, grid: [0x8794A0, 0x9AA6B0],
           // 2026-12-25（2）：人体と骨をもっと白く（skinRGB・boneRGB は 1 を超える明るさ。光の当たらない面も白く見えるように）、少し不透明に。
           // 不透明度を 0.32 まで上げた案は胃が乳白色に埋もれたので 0.24 にした。装置は背景の色へ 6 割寄せ、台の枠も明るく（天板 pad は濃いまま：白い人体が浮いて見える）
           skin: 0xE8F0F6, skinRGB: [1.35, 1.38, 1.42], skinA: [0.24, 2.0], bone: 0xF2F6FA, boneRGB: [1.30, 1.32, 1.35], boneA: [0.14, 1.0],
           rim: [0.95, 0.98, 1.0], stRim: [0.95, 0.80, 0.80], mucA: 0.24, equip: 0.6 }
};
let theme3d = THEME3D.dark;
/* X 線管・支柱・腕・歯車など装置の色を、配色の equip（0〜1）だけ背景の色へ寄せる。明るい配色で、濃い人体が濃い装置に重なって見えなくなるのを防ぐ */
function tintEquip(m) {
  const t = theme3d.equip || 0, base = new THREE.Color(m.userData.base);
  m.uniforms.uC.value.copy(base).lerp(new THREE.Color(theme3d.bg), t);
}
function setTheme3D(name) {
  theme3d = THEME3D[name] || THEME3D.dark;
  matWall.uniforms.uC.value.setHex(theme3d.wall); matFloor.uniforms.uC.value.setHex(theme3d.floor); matCeil.uniforms.uC.value.setHex(theme3d.ceil);
  for (const m of [matWall, matFloor, matCeil]) m.uniforms.uK.value.set(...(theme3d.room || [0.30, 0.66, 0.26]));
  matFrame.uniforms.uC.value.setHex(theme3d.frame); matPad.uniforms.uC.value.setHex(theme3d.pad);
  if (theme3d.skinRGB) matSkin.uniforms.uC.value.setRGB(...theme3d.skinRGB); else matSkin.uniforms.uC.value.setHex(theme3d.skin);
  matSkin.uniforms.uA.value.set(...theme3d.skinA); matSkin.uniforms.uR.value.setRGB(...theme3d.rim);
  if (theme3d.boneRGB) matBone.uniforms.uC.value.setRGB(...theme3d.boneRGB); else matBone.uniforms.uC.value.setHex(theme3d.bone);
  matBone.uniforms.uA.value.set(...theme3d.boneA); matBone.uniforms.uR.value.setRGB(...theme3d.rim);
  uRimS.value.setRGB(...theme3d.stRim); uMucA.value = theme3d.mucA;
  fadeParts.forEach(m => tintEquip(m.material));
  matGear.userData.base = matGear.userData.base || 0x6E7F8C; tintEquip(matGear);
  themeReady = true;
  if (roomGrid) { const c = roomGrid.geometry.attributes.color; const a = new THREE.Color(theme3d.grid[0]), b = new THREE.Color(theme3d.grid[1]);
    // 真ん中の線だけ濃く（GridHelper と同じ並び：1 本の線ごとに 4 点、真ん中は 10 本目）
    for (let i = 0; i < c.count; i++) { const k = Math.floor(i / 4) === 10 ? a : b; c.setXYZ(i, k.r, k.g, k.b); }
    c.needsUpdate = true; }
}
setTheme3D(document.documentElement.dataset.theme);
const OPERATOR_EYE = new THREE.Vector3(0, 128, 345);   // 操作室で座った術者の目の位置（窓から 95 cm、床から 128 cm。2026-11-03 に 118 cm から上げた）

/* ---- ガイド ---- */
const guides = new THREE.Group(); scene.add(guides);
const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-15, 8, 0), 11, 0x52B8CE, 3.0, 1.9);
guides.add(arrow);
