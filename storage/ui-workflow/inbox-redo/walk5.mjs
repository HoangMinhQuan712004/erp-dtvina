// Walk 5: states and timings with the test account: loading (delayed API), error (aborted API), mark unread, j/k, 390 flow, 390 bell. Run from the erp2 root.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^["']|["']$/g,'')]}));
const APP=(env.APP_URL||'http://127.0.0.1:13100/main').replace(/\/$/,'');
const OUT='storage/ui-workflow/inbox-redo';
const log=(...a)=>console.log(...a);
const browser=await chromium.launch();
async function login(ctx){const p=await ctx.newPage();await p.request.post(`${APP}/api/auth/sign-in/username`,{data:{username:env.E2E_EMAIL,password:env.E2E_PASSWORD},headers:{origin:new URL(APP).origin}});return p;}
try{
  // A. API names + loading + error at 1440
  let ctx=await browser.newContext({viewport:{width:1440,height:900}});let page=await login(ctx);
  const seen=new Set();page.on('request',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/')&&!/\.(js|ts|css)/.test(u.pathname))seen.add(r.method()+' '+u.pathname.replace(/^.*?\/api\//,'/api/')+u.search.slice(0,60))});
  await page.goto(`${APP}/inbox`,{waitUntil:'networkidle'});await page.waitForTimeout(1200);
  log('API CALLS:\n'+[...seen].join('\n'));
  await ctx.close();
  // loading state: delay inbox items
  ctx=await browser.newContext({viewport:{width:1440,height:900}});page=await login(ctx);
  await ctx.route(/\/api\/(notifications|inbox)[^?]*/,async r=>{await new Promise(s=>setTimeout(s,4000));r.continue()});
  await page.goto(`${APP}/inbox`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(2500);
  await page.screenshot({path:`${OUT}/now-1440-loading.png`});log('LOADING:',(await page.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,200));
  await ctx.close();
  // error state
  ctx=await browser.newContext({viewport:{width:1440,height:900}});page=await login(ctx);
  await ctx.route(/\/api\/(notifications|inbox)[^?]*/,r=>r.abort());
  await page.goto(`${APP}/inbox`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(6000);
  await page.screenshot({path:`${OUT}/now-1440-error.png`});log('ERROR:',(await page.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,300));
  await ctx.close();
  // mark unread + j/k timing
  ctx=await browser.newContext({viewport:{width:1440,height:900}});page=await login(ctx);
  await page.goto(`${APP}/inbox`,{waitUntil:'networkidle'});await page.waitForTimeout(1200);
  const items=page.locator('[data-inbox-item]');
  const t0=Date.now();await page.keyboard.press('j');await page.waitForFunction(()=>true);const t1=Date.now();
  log('j key ->',page.url().split('?')[1],t1-t0,'ms');
  await page.screenshot({path:`${OUT}/now-1440-after-j.png`});
  const unreadBtn=page.getByRole('button',{name:'Đánh dấu chưa đọc'});
  log('mark-unread buttons',await unreadBtn.count());
  const t2=Date.now();await unreadBtn.first().click();await page.getByRole('button',{name:'Đánh dấu đã đọc'}).first().waitFor({timeout:5000});
  log('mark unread -> button flips in',Date.now()-t2,'ms');
  await page.screenshot({path:`${OUT}/now-1440-marked-unread.png`});
  // hover row menu
  await items.nth(4).hover();await page.waitForTimeout(300);await page.screenshot({path:`${OUT}/now-1440-hover-row.png`});
  log('row buttons',await items.nth(4).locator('button').count());
  await ctx.close();
  // 390 flow
  ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});page=await login(ctx);
  await page.goto(`${APP}/`,{waitUntil:'networkidle'});await page.waitForTimeout(800);
  await page.screenshot({path:`${OUT}/now-390-home.png`});
  await page.getByRole('button',{name:/Thông báo, /}).tap();await page.waitForTimeout(1000);await page.screenshot({path:`${OUT}/now-390-bell.png`});
  await page.keyboard.press('Escape');
  await page.goto(`${APP}/inbox`,{waitUntil:'networkidle'});await page.waitForTimeout(1200);
  await page.locator('[data-inbox-item] button').nth(3).tap();await page.waitForTimeout(800);
  await page.screenshot({path:`${OUT}/now-390-detail.png`});
  log('390 detail url',page.url().split('?')[1]);
  await page.getByRole('button',{name:'Quay lại danh sách'}).tap();await page.waitForTimeout(500);
  await page.screenshot({path:`${OUT}/now-390-back.png`});
  const sc=await page.evaluate(()=>{const el=document.querySelector('[data-inbox-item]');let p=el;while(p&&getComputedStyle(p).overflowY!=='auto')p=p.parentElement;return p?p.scrollTop:-1});
  log('390 back: list scrollTop',sc);
  // phone nav
  await page.getByRole('button',{name:/menu|trình đơn/i}).first().tap().catch(()=>{});await page.waitForTimeout(700);await page.screenshot({path:`${OUT}/now-390-nav.png`});
  await ctx.close();
}catch(e){log('ERR',e)}finally{await browser.close();}
