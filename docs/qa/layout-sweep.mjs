import { chromium } from '/opt/npm-global/lib/node_modules/playwright/index.mjs';
const role = process.argv[2];
const BASE='http://localhost:4100';
const CRED={player:['sweep.player@example.com','Sweep12345'],owner:['demo.owner@fieldin.test','DemoPass123'],admin:['sweep.admin@example.com','Sweep12345']};
const PAGES={
 public:['/','/venues','/tournaments','/clubs','/leagues','/leaderboard','/play','/pickup','/news','/login','/register','/about','/faq','/contact','/terms','/privacy','/refunds','/football-jaipur','/blog','/list-your-venue'],
 player:['/players','/games','/rewards','/chats','/sos','/profile','/venues','/pickup'],
 owner:['/dashboard','/owner'],
 admin:['/admin']};
const W=[360,390,768,1024,1280,1536];
const b=await chromium.launch();
async function login(){
  const [id,pw]=CRED[role];
  const ctx=await b.newContext({viewport:{width:390,height:800}});const p=await ctx.newPage();
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded'});
  await p.fill('input[name=identifier]',id);await p.fill('input[name=password]',pw);
  await Promise.all([p.waitForResponse(r=>r.url().includes('/auth/login'),{timeout:15000}),p.keyboard.press('Enter')]);
  await p.waitForTimeout(800);
  const st=await ctx.storageState();await ctx.close();return st;
}
const state=role==='public'?undefined:await login();
const results=[];
for(const scheme of ['light','dark']){
  const ctx=await b.newContext({viewport:{width:360,height:800},colorScheme:scheme,storageState:state});
  const p=await ctx.newPage();let errs=[],bad=[];
  p.on('pageerror',e=>errs.push(e.message.slice(0,120)));
  p.on('response',r=>{if(r.status()>=400&&!r.url().includes('/auth/refresh'))bad.push(r.status()+' '+r.url().replace(BASE,'').slice(0,60));});
  for(const path of PAGES[role]){
    errs=[];bad=[];
    try{await p.goto(BASE+path,{waitUntil:'domcontentloaded',timeout:15000});await p.waitForTimeout(900);}catch(e){results.push({role,scheme,path,err:'goto '+e.message.slice(0,60)});continue;}
    const final=new URL(p.url()).pathname;
    for(const w of W){
      await p.setViewportSize({width:w,height:800});await p.waitForTimeout(120);
      const m=await p.evaluate(()=>{const iw=innerWidth;const off=[];
        for(const el of document.querySelectorAll('body *')){const r=el.getBoundingClientRect();if(r.width>0&&r.height>0&&r.right>iw+2&&getComputedStyle(el).position!=='fixed'){let a=el,clipped=false;while(a=a.parentElement){const o=getComputedStyle(a).overflowX;if((o==='auto'||o==='scroll'||o==='hidden')&&a!==document.documentElement&&a!==document.body){clipped=true;break;}}if(!clipped&&off.length<3)off.push(el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.split(' ')[0]:''));}}
        const small=[...document.querySelectorAll('a,button,input,select,textarea,[role=button]')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&(r.height<30||r.width<30)&&e.type!=='hidden'&&e.type!=='checkbox'&&e.type!=='radio'&&!(e.tagName==='A'&&e.closest('p,li,span,.small,footer'))}).length;
        return{sx:document.documentElement.scrollWidth>iw+1,off,small}});
      if(m.sx||m.off.length||(w===360&&m.small>0)) results.push({role,scheme,path,final,w,sx:m.sx,off:m.off,small:w===360?m.small:undefined});
    }
    if(errs.length||bad.length)results.push({role,scheme,path,errs:[...new Set(errs)],bad:[...new Set(bad)]});
    await p.setViewportSize({width:360,height:800});
  }
  await ctx.close();
}
console.log(JSON.stringify({role,pages:PAGES[role].length,checks:PAGES[role].length*W.length*2,issues:results.length,results},null,0));
await b.close();
