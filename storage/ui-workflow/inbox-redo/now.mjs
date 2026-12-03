// Current-state pass of the Inbox: sign in with the test account, open /inbox at four sizes, screenshot. Run from the erp2 root.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^["']|["']$/g,'')]}));
const APP = (env.APP_URL||'http://127.0.0.1:13100/main').replace(/\/$/,'');
const OUT='storage/ui-workflow/inbox-redo';
const sizes=[['1440',{width:1440,height:900},false],['1024',{width:1024,height:768},true],['768',{width:768,height:1024},true],['390',{width:390,height:844},true]];
const browser=await chromium.launch();
try{
for(const [name,viewport,touch] of sizes){
  const ctx=await browser.newContext({viewport,hasTouch:touch,isMobile:name==='390'});
  const page=await ctx.newPage();
  const r=await page.request.post(`${APP}/api/auth/sign-in/username`,{data:{username:env.E2E_EMAIL,password:env.E2E_PASSWORD},headers:{origin:new URL(APP).origin}});
  console.log(name,'signin',r.status());
  const t0=Date.now();
  await page.goto(`${APP}/inbox`,{waitUntil:'networkidle',timeout:60000});
  console.log(name,'loaded ms',Date.now()-t0);
  await page.waitForTimeout(1500);
  await page.screenshot({path:`${OUT}/now-${name}-open.png`});
  console.log(name, (await page.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,900));
  await ctx.close();
}
}finally{await browser.close();}
