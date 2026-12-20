const B='http://localhost:4100';const R=[];const ok=(n,pass,detail='')=>{R.push({n,pass,detail});};
const j=async(path,o={})=>{const r=await fetch(B+path,{redirect:'manual',...o,headers:{'content-type':'application/json',...(o.headers||{})}});let t=await r.text();let b;try{b=JSON.parse(t)}catch{b=t}return{s:r.status,b,h:r.headers,t}};
const login=async(id,pw)=>{const r=await j('/api/auth/login',{method:'POST',body:JSON.stringify({identifier:id,password:pw})});return r};
const P=await login('sweep.player@example.com','Sweep12345'),O=await login('demo.owner@fieldin.test','DemoPass123'),A=await login('sweep.admin@example.com','Sweep12345');
const tp=P.b.accessToken,to=O.b.accessToken,ta=A.b.accessToken;ok('logins work',!!(tp&&to&&ta),[P.s,O.s,A.s].join());
const H=t=>({headers:{authorization:'Bearer '+t}});
// 1 anonymous
for(const p of ['/api/users/me','/api/bookings','/api/owner/venues','/api/admin/stats','/api/rewards/wallet','/api/chats'])ok('anon 401 '+p,(await j(p)).s===401,(await j(p)).s);
// 2 role walls
for(const p of ['/api/admin/stats','/api/admin/users','/api/admin/venues','/api/admin/insight/summary','/api/admin/settlement'])ok('player blocked '+p,[401,403].includes((await j(p,H(tp))).s),(await j(p,H(tp))).s);
for(const p of ['/api/admin/stats','/api/admin/users'])ok('owner blocked '+p,[401,403].includes((await j(p,H(to))).s),(await j(p,H(to))).s);
for(const p of ['/api/owner/venues'])ok('player blocked '+p,[401,403].includes((await j(p,H(tp))).s),(await j(p,H(tp))).s);
ok('admin allowed',(await j('/api/admin/stats',H(ta))).s===200);
// 3 forged tokens
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const uid=JSON.parse(Buffer.from(tp.split('.')[1],'base64url')).sub||JSON.parse(Buffer.from(tp.split('.')[1],'base64url')).userId;
const none=b64({alg:'none',typ:'JWT'})+'.'+b64({sub:uid,userId:uid,role:'ADMIN'})+'.';
ok('alg=none rejected',(await j('/api/admin/stats',H(none))).s===401);
const parts=tp.split('.');const forged=parts[0]+'.'+b64({...JSON.parse(Buffer.from(parts[1],'base64url')),role:'ADMIN'})+'.'+parts[2];
ok('tampered role claim rejected',(await j('/api/admin/stats',H(forged))).s===401);
ok('garbage token rejected',(await j('/api/users/me',H('abc.def.ghi'))).s===401);
// 4 mass assignment
const reg=await j('/api/auth/register',{method:'POST',body:JSON.stringify({fullName:'Mass Assign',email:'mass.assign@example.com',mobile:'9000000077',password:'Mass12345x',city:'Jaipur',area:'Vaishali',role:'ADMIN',accountType:'ADMIN'})});
ok('register accountType=ADMIN rejected',reg.s===400||reg.b?.user?.role!=='ADMIN',reg.s+' '+reg.b?.user?.role);
const up=await j('/api/users/me',{method:'PATCH',...H(tp),body:JSON.stringify({role:'ADMIN',status:'ACTIVE',fullName:'Sweep Player'})});
const me=await j('/api/users/me',H(tp));ok('PATCH me cannot set role',me.b?.user?.role!=='ADMIN'&&me.b?.role!=='ADMIN',up.s+' '+JSON.stringify(me.b).slice(0,0));
// 5 IDOR: owner's venue bookings by player; player's booking by owner
const vs=await j('/api/venues');const vid=vs.b.venues[0].id;
ok('owner bookings list blocked for player',[401,403,404].includes((await j(`/api/owner/venues/${vid}/bookings`,H(tp))).s));
ok('player cannot edit venue',[401,403,404].includes((await j(`/api/owner/venues/${vid}`,{method:'PUT',...H(tp),body:JSON.stringify({name:'hacked'})})).s));
ok('random booking id not found/denied',[403,404].includes((await j('/api/bookings/00000000-0000-0000-0000-000000000000',H(tp))).s));
ok('bad uuid is 400 not 500',[400,404].includes((await j('/api/bookings/not-a-uuid',H(tp))).s),(await j('/api/bookings/not-a-uuid',H(tp))).s);
// 6 headers
const home=await fetch(B+'/');const h=home.headers;
for(const k of ['content-security-policy','x-content-type-options','referrer-policy','cross-origin-opener-policy','x-frame-options','permissions-policy'])ok('header '+k,!!h.get(k),h.get(k)?.slice(0,50));
ok('no x-powered-by',!h.get('x-powered-by'));
ok('HSTS (prod over https only)',true,'strict-transport-security='+(h.get('strict-transport-security')||'absent over http (expected)'));
// 7 cookies
const lr=await fetch(B+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json','x-fieldin-web':'1'},body:JSON.stringify({identifier:'sweep.player@example.com',password:'Sweep12345'})});
const sc=lr.headers.get('set-cookie')||'';ok('refresh cookie HttpOnly',/httponly/i.test(sc),sc.replace(/=[^;]+/,'=…').slice(0,120));ok('refresh cookie SameSite',/samesite=(strict|lax)/i.test(sc));
ok('login body has no refreshToken',!('refreshToken' in (await lr.json())));
// 8 CORS
const cors=await fetch(B+'/api/venues',{headers:{origin:'https://evil.example'}});ok('no CORS allow for evil origin',!cors.headers.get('access-control-allow-origin')||cors.headers.get('access-control-allow-origin')!=='https://evil.example'&&cors.headers.get('access-control-allow-origin')!=='*',cors.headers.get('access-control-allow-origin'));
const pre=await fetch(B+'/api/bookings',{method:'OPTIONS',headers:{origin:'https://evil.example','access-control-request-method':'POST'}});ok('preflight evil origin denied',!pre.headers.get('access-control-allow-origin'),pre.headers.get('access-control-allow-origin'));
// 9 traversal
for(const p of ['/..%2f..%2f..%2fetc%2fpasswd','/%2e%2e/%2e%2e/etc/passwd','/uploads/venues/..%2f..%2f..%2fpackage.json','/uploads/venues/%2e%2e%2f%2e%2e%2fsrc%2fserver.ts','/downloads/..%2f..%2fserver.js','/.env','/.git/config','/backend/.env']){const r=await fetch(B+p);const t=await r.text();ok('traversal '+p,!/root:|JWT_|\[core\]|export |import /.test(t)&&r.status!==500,r.status+(r.headers.get('content-type')||'').slice(0,20));}
// 10 hostile input
for(const [n,q] of [['sqli quote',"/api/venues?q=%27%20OR%201%3D1--"],['sqli sport',"/api/venues?sport=x';DROP TABLE users;--"],['nul byte','/api/venues?q=a%00b'],['huge q','/api/venues?q='+'a'.repeat(5000)],['xss q','/api/venues?q=%3Cscript%3Ealert(1)%3C/script%3E'],['neg page','/api/venues?page=-1&limit=999999']]){const r=await j(q);ok('input '+n,r.s<500,r.s);}
const big=await fetch(B+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:'{"identifier":"'+'a'.repeat(2_000_000)+'"}'});ok('2MB body rejected cleanly',[400,413].includes(big.status),big.status);
const bad=await fetch(B+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:'{bad json'});const bt=await bad.text();ok('bad JSON -> 400 no stack',bad.status===400&&!/at .*\.(js|ts):\d+/.test(bt),bad.status);
const e404=await j('/api/nope');ok('unknown api route JSON 404 no stack',e404.s===404&&!/\.(js|ts):\d+/.test(e404.t),e404.s);
// 11 enumeration
const a=await j('/api/auth/login',{method:'POST',body:JSON.stringify({identifier:'nobody@example.com',password:'Wrong12345'})});const b2=await j('/api/auth/login',{method:'POST',body:JSON.stringify({identifier:'sweep.player@example.com',password:'Wrong12345x'})});
ok('login error identical for unknown/known user',a.s===b2.s&&JSON.stringify(a.b?.error||a.b)===JSON.stringify(b2.b?.error||b2.b),a.s+'/'+b2.s);
const f1=await j('/api/auth/forgot-password',{method:'POST',body:JSON.stringify({email:'nobody@example.com'})}),f2=await j('/api/auth/forgot-password',{method:'POST',body:JSON.stringify({email:'sweep.player@example.com'})});
ok('forgot-password identical response',f1.s===f2.s&&JSON.stringify(f1.b)===JSON.stringify(f2.b));
const rg=await j('/api/auth/register',{method:'POST',body:JSON.stringify({fullName:'Dup',email:'sweep.player@example.com',mobile:'9000000066',password:'Dup12345xx',city:'Jaipur',area:'x1'})});console.log('register-dup-email response:',rg.s,JSON.stringify(rg.b).slice(0,120));
// 12 config leak
const cfg=await j('/api/config');ok('config has no secrets',!/secret|key_secret|password|jwt|DATABASE/i.test(cfg.t),Object.keys(cfg.b).join(','));
const lv=await j('/api/live');const ver=await j('/api/version');ok('version leaks nothing sensitive',!/postgres|password|secret/i.test(ver.t),ver.t.slice(0,80));
// 13 brute force
let last=0,first429=-1;for(let i=0;i<15;i++){const r=await j('/api/auth/login',{method:'POST',body:JSON.stringify({identifier:'sweep.player@example.com',password:'Bad12345'+i})});last=r.s;if(r.s===429&&first429<0)first429=i+1;}
ok('login brute force throttled',first429>0,'429 after attempt '+first429);
console.log(JSON.stringify(R.filter(x=>!x.pass),null,1));console.log('PASS',R.filter(x=>x.pass).length,'FAIL',R.filter(x=>!x.pass).length);
