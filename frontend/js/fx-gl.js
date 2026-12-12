// FieldIn real-3D layer (v29). Raw WebGL, no libraries, CSP-safe ('self' only).
// Hero: a lit, procedurally textured sport ball (football / cricket / basketball / tennis / volleyball / plain) floating over a glowing pitch,
// with drifting light particles, pointer + scroll parallax. Hover a sport pill and the ball turns into that sport.
// Other pages: a small spinning ball badge in the page header.
// Safety: obeys the fx3d tier (reduce-motion / Data Saver / 2G => nothing). 'lite' => lower resolution, 30 fps, fewer particles.
// If WebGL is unavailable nothing is added and the old CSS 3D ball stays.
const tier = document.documentElement.dataset.fx || 'full';

const SPORTS = [
  { slug: 'football', name: 'Football', type: 0, base: [0.97, 0.98, 1.0], accent: [0.04, 0.08, 0.14] },
  { slug: 'cricket', name: 'Cricket', type: 1, base: [0.72, 0.1, 0.1], accent: [0.98, 0.97, 0.94] },
  { slug: 'basketball', name: 'Basketball', type: 2, base: [0.92, 0.4, 0.06], accent: [0.08, 0.04, 0.0] },
  { slug: 'tennis', name: 'Tennis', type: 3, base: [0.78, 0.93, 0.2], accent: [1, 1, 1] },
  { slug: 'volleyball', name: 'Volleyball', type: 4, base: [0.99, 0.82, 0.25], accent: [0.11, 0.3, 0.85] },
  { slug: 'badminton', name: 'Badminton', type: 5, base: [0.95, 0.96, 0.99], accent: [0.49, 0.23, 0.93] },
  { slug: 'table-tennis', name: 'Table tennis', type: 5, base: [0.98, 0.58, 0.2], accent: [1, 1, 1] },
];
const bySlug = Object.fromEntries(SPORTS.map((s) => [s.slug, s]));

if (tier !== 'off') {
  const css = `
.gl-wrap{position:absolute;pointer-events:none;z-index:0;overflow:visible}
.gl-wrap canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.gl-hero canvas{-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 22%,#000 92%,transparent 100%);mask-image:linear-gradient(90deg,transparent 0,#000 22%,#000 92%,transparent 100%)}
.gl-hero{right:0;top:0;bottom:0;width:min(46%,640px)}
.gl-badge{right:max(14px,2%);top:6px;width:104px;height:104px}
.hero>*:not(.gl-wrap):not(.scene):not(.fx-scene),.l-hero>*:not(.gl-wrap):not(.fx-scene){position:relative;z-index:1}
html[data-gl="1"] .fx-scene,html[data-gl="1"] .scene{display:none!important}
.gl-chip{position:absolute;padding:9px 14px;border-radius:14px;font-weight:700;font-size:.82rem;line-height:1.2;color:#fff;white-space:nowrap;
 background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.24);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
 box-shadow:0 18px 36px -14px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.25);
 transform:translate3d(calc(var(--px,0)*var(--d,20)*1px),calc(var(--py,0)*var(--d,20)*.7px),0);transition:transform .2s ease-out}
.gl-chip b{color:#52E979;font-size:1rem;margin-right:5px}
.gl-chip.a{left:4%;top:14%;--d:34}.gl-chip.b{right:2%;top:46%;--d:-26}.gl-chip.c{left:10%;bottom:20%;--d:18}
.gl-chip.a b{display:inline-block;min-width:1ch}
@media(max-width:1000px){.gl-hero{width:46%}.gl-chip.b,.gl-chip.c{display:none}}
@media(max-width:700px){.gl-hero{top:-4px;right:-6px;bottom:auto;width:150px;height:150px}.gl-chip{display:none}
 .hero .hero-eyebrow,.l-hero .l-eye{padding-right:120px}}
@media(max-width:300px){.gl-wrap{display:none}}
@media print{.gl-wrap{display:none}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);

  // ---------- tiny math ----------
  const M = {
    persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2), nf = 1 / (n - fa); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]; },
    look(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
    },
    mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3]; return o; },
    model(x, y, z, s, ry, rx, rz) {
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
      // R = Rz * Rx * Ry
      const r00 = cz * cy - sz * sx * sy, r01 = -sz * cx, r02 = cz * sy + sz * sx * cy;
      const r10 = sz * cy + cz * sx * sy, r11 = cz * cx, r12 = sz * sy - cz * sx * cy;
      const r20 = -cx * sy, r21 = sx, r22 = cx * cy;
      return [r00 * s, r10 * s, r20 * s, 0, r01 * s, r11 * s, r21 * s, 0, r02 * s, r12 * s, r22 * s, 0, x, y, z, 1];
    },
  };

  // 12 icosahedron vertices + 20 face centres = the 32 cells of a football
  const centres = (() => {
    const t = (1 + Math.sqrt(5)) / 2; const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const n = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
    return [...v.map(n), ...F.map((f) => n([0, 1, 2].map((k) => v[f[0]][k] + v[f[1]][k] + v[f[2]][k])))].flat();
  })();

  const SPHERE = (() => {
    const La = 40, Lo = 64, p = [], idx = [];
    for (let i = 0; i <= La; i++) { const th = (i / La) * Math.PI; for (let j = 0; j <= Lo; j++) { const ph = (j / Lo) * Math.PI * 2; p.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)); } }
    for (let i = 0; i < La; i++) for (let j = 0; j < Lo; j++) { const a = i * (Lo + 1) + j, b = a + Lo + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    return { p: new Float32Array(p), idx: new Uint16Array(idx) };
  })();

  // ---------- shaders ----------
  const BALL_VS = `attribute vec3 a;uniform mat4 uVP,uM;varying vec3 vN,vO,vW;
void main(){vec4 w=uM*vec4(a,1.);vW=w.xyz;vN=normalize(mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*a);vO=a;gl_Position=uVP*w;}`;
  const BALL_FS = `precision mediump float;varying vec3 vN,vO,vW;uniform vec3 uEye,uBase,uAcc,uC[32];uniform int uType;uniform float uT;
float hash(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
void main(){
 vec3 o=normalize(vO);vec3 col=uBase;float rough=.35;float bump=0.;
 if(uType==0){float d1=-2.,d2=-2.;int id=0;for(int i=0;i<32;i++){float d=dot(o,uC[i]);if(d>d1){d2=d1;d1=d;id=i;}else if(d>d2){d2=d;}}
  float seam=smoothstep(.0,.045,d1-d2);col=id<12?uAcc:uBase;col=mix(vec3(.02,.03,.05),col,seam);bump=1.-seam;rough=.3;}
 else if(uType==1){float eq=abs(o.y);float seam=smoothstep(.05,.075,eq);float st=step(.5,fract(atan(o.z,o.x)*14.));
  col=mix(uBase,uBase*.55,smoothstep(.0,.2,1.-eq)*.5);col=mix(uAcc,col,seam);col=mix(col,vec3(.35,.05,.05),(1.-smoothstep(.0,.012,abs(eq-.075)))*.0);
  col=mix(col,vec3(.55,.5,.45),(1.-seam)*st*.6);rough=.5;}
 else if(uType==2){float w=.028;float cA=abs(abs(o.z)-.62*cos(o.y*1.3));
  float lines=min(min(abs(o.y),abs(o.x)),min(cA,10.));float seam=smoothstep(w,w+.02,lines);
  float peb=hash(floor(o*90.));col=uBase*(.9+.2*peb);col=mix(uAcc,col,seam);bump=(1.-seam)+peb*.25;rough=.55;}
 else if(uType==3){float s=o.y-.62*sin(2.*atan(o.z,o.x));float seam=smoothstep(.03,.07,abs(s));float fz=hash(floor(o*140.));
  col=uBase*(.88+.18*fz);col=mix(vec3(.98),col,seam);rough=.65;}
 else if(uType==4){float t=o.x*.9+o.y*.55+.45*sin(o.z*3.1+o.x);float b=mod(t*2.4+6.,3.);float edge=smoothstep(.0,.05,min(fract(b),1.-fract(b)));
  col=b<1.?uBase:(b<2.?vec3(.97,.97,.95):uAcc);col=mix(vec3(.05,.07,.15),col,edge);rough=.4;}
 else {float eq=smoothstep(.02,.05,abs(o.y));col=mix(uAcc,uBase,eq);rough=.3;}
 vec3 n=normalize(vN);vec3 V=normalize(uEye-vW);
 vec3 L=normalize(vec3(-.55,.8,.6));float dif=max(dot(n,L),0.);float wrap=max(dot(n,L)*.5+.5,0.);
 vec3 H=normalize(L+V);float sp=pow(max(dot(n,H),0.),mix(90.,18.,rough))*(1.-rough*.6);
 float fr=pow(1.-max(dot(n,V),0.),3.);
 vec3 amb=mix(vec3(.2,.2,.2),vec3(.36,.36,.4),n.y*.5+.5);
 vec3 rimL=normalize(vec3(.8,.1,-.7));float rim=pow(max(dot(n,rimL),0.),2.)*.5;
 vec3 c=col*(amb+wrap*.3+dif*.95)+vec3(1.,.97,.9)*sp*.8+vec3(.4,1.,.7)*rim*.22+vec3(.1,.95,.8)*fr*.12;
 c*=1.-bump*.12;c=pow(c,vec3(.95));gl_FragColor=vec4(c,1.);}`;
  const FLOOR_VS = `attribute vec2 a;uniform mat4 uVP;varying vec2 vP;void main(){vP=a;gl_Position=uVP*vec4(a.x,0.,a.y,1.);}`;
  const FLOOR_FS = `precision mediump float;varying vec2 vP;uniform float uT,uH;uniform vec2 uB;
float ln(float v,float w){float f=abs(fract(v-.5)-.5);return 1.-smoothstep(0.,w,f);}
void main(){
 float c=cos(-.42),s=sin(-.42);vec2 q=vec2(c*vP.x-s*vP.y,s*vP.x+c*vP.y);
 float fade=1.-smoothstep(4.,15.,length(vP));
 float grid=max(ln(q.x*.5,.02),ln(q.y*.5,.02))*.16;
 vec2 hp=vec2(8.,4.8);vec2 a=abs(q);
 float box=1.-smoothstep(0.,.07,abs(max(a.x-hp.x,a.y-hp.y)));
 float mid=1.-smoothstep(0.,.07,abs(q.x));
 float circ=1.-smoothstep(0.,.07,abs(length(q)-2.1));
 float spot=1.-smoothstep(0.,.14,length(q));
 float boxA=1.-smoothstep(0.,.07,abs(max(a.x-(hp.x-2.4),a.y-1.9)));boxA*=step(hp.x-2.4,a.x);
 float pit=(box+mid*step(a.x,hp.x)+circ+spot+boxA)*step(max(a.x-hp.x,a.y-hp.y),.08);
 float pulse=.75+.25*sin(uT*1.6-length(q)*.9);
 vec3 g=vec3(.32,.92,.47),t=vec3(.08,.85,.78);
 vec3 col=mix(t,g,smoothstep(-8.,8.,q.x));
 float pool=exp(-dot(vP-uB,vP-uB)/(2.6+uH*1.1))*.55;
 float shadow=exp(-dot(vP-uB,vP-uB)/(.7+uH*.35))*.5;
 float a1=(grid+pit*.9*pulse)*fade;
 vec3 rgb=col*(a1+pool*.5)+vec3(.12,.55,.4)*pool*.25;
 float al=clamp(a1+pool*.45,0.,1.);
 rgb*=1.-shadow;al=max(al,shadow*.55);
 gl_FragColor=vec4(rgb*(1.-shadow*.0),al);}`;
  const PT_VS = `attribute vec4 a;uniform mat4 uVP;uniform float uT,uD;varying float vA;varying vec3 vC;
void main(){float sp=.18+a.w*.35;float y=mod(a.y*7.+uT*sp,7.);vec3 p=vec3((a.x-.5)*17.+sin(uT*.3+a.z*20.)*.4,y,(a.z-.5)*10.-1.5);
 gl_Position=uVP*vec4(p,1.);gl_PointSize=(1.5+a.w*4.5)*uD*(9./gl_Position.w);vA=sin(3.14159*y/7.)*(.35+a.w*.65);vC=mix(vec3(.32,.95,.5),vec3(.1,.9,.85),a.z);}`;
  const PT_FS = `precision mediump float;varying float vA;varying vec3 vC;void main(){vec2 d=gl_PointCoord-.5;float r=length(d)*2.;float k=smoothstep(1.,.0,r);gl_FragColor=vec4(vC*k*vA,k*vA);}`;

  // ---------- engine ----------
  let live = null; // only one WebGL context at a time
  function create(host, mode) {
    const wrap = document.createElement('div'); wrap.className = 'gl-wrap ' + (mode === 'hero' ? 'gl-hero' : 'gl-badge'); wrap.setAttribute('aria-hidden', 'true');
    const cv = document.createElement('canvas'); wrap.append(cv);
    const gl = cv.getContext('webgl', { alpha: true, antialias: tier === 'full', premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const prog = (vs, fs) => {
      const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
      const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i); u[inf.name.replace('[0]', '')] = gl.getUniformLocation(p, inf.name); }
      return { p, u };
    };
    let ball, floor, pts;
    try { ball = prog(BALL_VS, BALL_FS); if (mode === 'hero') { floor = prog(FLOOR_VS, FLOOR_FS); pts = prog(PT_VS, PT_FS); } } catch (e) { console.warn('fx-gl shader', e); return null; }
    const buf = (data, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
    const sphP = buf(SPHERE.p), sphI = buf(SPHERE.idx, gl.ELEMENT_ARRAY_BUFFER);
    const flB = mode === 'hero' ? buf(new Float32Array([-16, -16, 16, -16, -16, 16, 16, -16, 16, 16, -16, 16])) : null;
    const NP = tier === 'lite' ? 40 : 90;
    const ptB = mode === 'hero' ? buf(new Float32Array(Array.from({ length: NP * 4 }, () => Math.random()))) : null;
    gl.enable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.clearColor(0, 0, 0, 0);

    const S = { w: 0, h: 0, dpr: 1, px: 0, py: 0, tx: 0, ty: 0, spin: 0, spinV: 0.55, sport: SPORTS[0], t0: performance.now(), swap: -9, run: true, vis: true, raf: 0, last: 0, lastScroll: scrollY, hover: 0 };
    const size = () => {
      const r = wrap.getBoundingClientRect(); const d = Math.min(devicePixelRatio || 1, tier === 'lite' ? 1 : 1.75);
      S.dpr = d; S.w = Math.max(2, Math.round(r.width * d)); S.h = Math.max(2, Math.round(r.height * d));
      if (cv.width !== S.w || cv.height !== S.h) { cv.width = S.w; cv.height = S.h; }
    };
    const ro = new ResizeObserver(size); ro.observe(wrap);
    const io = new IntersectionObserver((e) => { S.vis = e[0].isIntersecting; if (S.vis) kick(); }); io.observe(wrap);

    let chipName = null;
    const pageSport = bySlug[(location.pathname.match(/\/([a-z-]+)-jaipur/) || [])[1]]; if (pageSport) { S.sport = pageSport; S.lock = true; }
    const setSport = (sp) => { if (!sp || sp === S.sport) return; S.sport = sp; S.swap = (performance.now() - S.t0) / 1000; S.spinV = 4.5; if (chipName) chipName.textContent = sp.name; };
    S.setSport = setSport;

    // pointer / tilt parallax
    const onMove = (e) => { S.tx = (e.clientX / innerWidth) * 2 - 1; S.ty = (e.clientY / innerHeight) * 2 - 1; };
    addEventListener('pointermove', onMove, { passive: true });
    const onTilt = (e) => { if (e.gamma == null) return; S.tx = Math.max(-1, Math.min(1, e.gamma / 30)); S.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 40)); };
    addEventListener('deviceorientation', onTilt, { passive: true });

    if (mode === 'hero') {
      const chips = [['a', '', ''], ['b', '20%', 'off at off-peak hours'], ['c', '25%', 'off flash slots']];
      chips.forEach(([k, b, t]) => { const c = document.createElement('div'); c.className = 'gl-chip ' + k; if (k === 'a') { const i = document.createElement('b'); i.textContent = '●'; chipName = document.createElement('span'); chipName.textContent = S.sport.name; c.append(i, chipName); } else { const i = document.createElement('b'); i.textContent = b; c.append(i, t); } wrap.append(c); });
      // hover / focus a sport pill => ball becomes that sport
      const pills = [...host.querySelectorAll('.hero-sports a')];
      const handlers = pills.map((a) => { const sl = (a.getAttribute('href') || '').split('sport=')[1]; const fn = () => { S.hover = performance.now(); setSport(bySlug[sl]); }; a.addEventListener('pointerenter', fn); a.addEventListener('focus', fn); return [a, fn]; });
      S.cleanupPills = () => handlers.forEach(([a, fn]) => { a.removeEventListener('pointerenter', fn); a.removeEventListener('focus', fn); });
    }

    const frame = (now) => {
      S.raf = 0; if (!S.run || !wrap.isConnected) { destroy(); return; }
      if (!S.vis || document.hidden) return;
      if (tier === 'lite' && now - S.last < 33) { S.raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(0.05, (now - (S.last || now)) / 1000); S.last = now;
      const t = (now - S.t0) / 1000;
      const sc = scrollY; S.spinV += Math.min(6, Math.abs(sc - S.lastScroll) * 0.02); S.lastScroll = sc; S.spinV += (0.55 - S.spinV) * Math.min(1, dt * 2.2);
      S.spin += S.spinV * dt; S.px += (S.tx - S.px) * Math.min(1, dt * 4); S.py += (S.ty - S.py) * Math.min(1, dt * 4);
      if (mode === 'hero' && !S.lock && now - S.hover > 6000 && t - S.swap > 4.2) { const i = SPORTS.indexOf(S.sport); setSport(SPORTS[(i + 1) % SPORTS.length]); }
      host.style.setProperty('--px', S.px.toFixed(3)); wrap.style.setProperty('--px', S.px.toFixed(3)); wrap.style.setProperty('--py', S.py.toFixed(3));
      size(); gl.viewport(0, 0, S.w, S.h); gl.clear(gl.COLOR_BUFFER_BIT);
      const asp = S.w / S.h; let eye, tgt, y0, R;
      if (mode === 'hero') { eye = [S.px * 1.6, 3.3 - S.py * 0.7, 10.6]; tgt = [0, 1.45, 0]; y0 = 2.05; R = 1.7; } else { eye = [0, 0, 4.6]; tgt = [0, 0, 0]; y0 = 0; R = 1.18; }
      const fov = mode === 'hero' ? (asp < 0.9 ? 0.78 : 0.62) : 0.6;
      const VP = M.mul(M.persp(fov, asp, 0.1, 60), M.look(eye, tgt, [0, 1, 0]));
      const k = Math.max(0, (t - S.swap) / 0.75); const pop = k >= 1 ? 1 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 9) * 0.35 - (1 - k) * 0.2;
      const by = y0 + (mode === 'hero' ? Math.sin(t * 1.25) * 0.22 : 0);
      if (mode === 'hero') {
        gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(floor.p); gl.uniformMatrix4fv(floor.u.uVP, false, VP); gl.uniform1f(floor.u.uT, t); gl.uniform1f(floor.u.uH, by - 0.8); gl.uniform2f(floor.u.uB, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, flB); const fa = gl.getAttribLocation(floor.p, 'a'); gl.enableVertexAttribArray(fa); gl.vertexAttribPointer(fa, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(fa);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(pts.p); gl.uniformMatrix4fv(pts.u.uVP, false, VP); gl.uniform1f(pts.u.uT, t); gl.uniform1f(pts.u.uD, S.dpr);
        gl.bindBuffer(gl.ARRAY_BUFFER, ptB); const pa = gl.getAttribLocation(pts.p, 'a'); gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.POINTS, 0, NP); gl.disableVertexAttribArray(pa);
      }
      gl.enable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(ball.p);
      const Mm = M.model(0, by, 0, R * pop, S.spin + S.px * 0.35, 0.34 + S.py * 0.18, 0.18);
      gl.uniformMatrix4fv(ball.u.uVP, false, VP); gl.uniformMatrix4fv(ball.u.uM, false, Mm); gl.uniform3fv(ball.u.uEye, eye); gl.uniform3fv(ball.u.uBase, S.sport.base); gl.uniform3fv(ball.u.uAcc, S.sport.accent);
      gl.uniform3fv(ball.u.uC, centres); gl.uniform1i(ball.u.uType, S.sport.type); gl.uniform1f(ball.u.uT, t);
      gl.bindBuffer(gl.ARRAY_BUFFER, sphP); const ba = gl.getAttribLocation(ball.p, 'a'); gl.enableVertexAttribArray(ba); gl.vertexAttribPointer(ba, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphI); gl.drawElements(gl.TRIANGLES, SPHERE.idx.length, gl.UNSIGNED_SHORT, 0); gl.disableVertexAttribArray(ba);
      S.raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!S.raf && S.run) S.raf = requestAnimationFrame(frame); };
    document.addEventListener('visibilitychange', kick);
    const destroy = () => {
      S.run = false; cancelAnimationFrame(S.raf); ro.disconnect(); io.disconnect(); removeEventListener('pointermove', onMove); removeEventListener('deviceorientation', onTilt);
      document.removeEventListener('visibilitychange', kick); S.cleanupPills && S.cleanupPills(); const ext = gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); wrap.remove(); if (live === S) live = null;
    };
    S.destroy = destroy;
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); destroy(); });
    host.append(wrap); size(); kick();
    return S;
  }

  function mount() {
    const main = document.getElementById('main'); if (!main) return;
    const hero = main.querySelector('.hero, .l-hero');
    const head = hero ? null : main.querySelector('.page-head, .l-w > h1');
    const host = hero || (head && (head.closest('.page-head') || head.parentElement));
    if (live && live.host === host && host && host.querySelector(':scope > .gl-wrap')) return;
    if (live) { live.destroy(); live = null; }
    if (!host || host.querySelector(':scope > .gl-wrap')) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    let S = null; try { S = create(host, hero ? 'hero' : 'badge'); } catch (e) { console.warn('fx-gl', e); }
    if (S) { S.host = host; live = S; document.documentElement.dataset.gl = '1'; }
  }
  let raf = 0; const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mount); };
  // Start the 3D ball only after the page has painted and the browser is idle: building a WebGL scene is heavy
  // and used to delay the first paint. The CSS ball is shown until then.
  const afterPaint = (fn) => requestAnimationFrame(() => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : fn()), 0));
  const boot = () => { afterPaint(mount); const m = document.getElementById('main'); if (m) new MutationObserver(again).observe(m, { childList: true }); addEventListener('fieldin:route', again); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot();
}
export {};
