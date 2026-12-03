// Walk 2: kinds Duyệt / Phân việc, selecting and marking items, 1440. Run from the erp2 root.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^["']|["']$/g,'')]}));
const APP=(env.APP_URL||'http://127.0.0.1:13100/main').replace(/\/$/,'');
const OUT='storage/ui-workflow/inbox-redo';
const log=(...a)=>console.log(...a);
const txt=async(p)=>(await p.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,700);
const browser=await chromium.launch();
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  await page.request.post(`${APP}/api/auth/sign-in/username`,{data:{username:env.E2E_EMAIL,password:env.E2E_PASSWORD},headers:{origin:new URL(APP).origin}});
  for(const kind of ['approval','work']){
    await page.goto(`${APP}/inbox?kind=${kind}`,{waitUntil:'networkidle'}); await page.waitForTimeout(1500);
    await page.screenshot({path:`${OUT}/now-1440-kind-${kind}.png`});
    log(kind.toUpperCase(),await txt(page));
  }
  // all view: click second item, time the detail, mark unread via detail button
  await page.goto(`${APP}/inbox`,{waitUntil:'networkidle'}); await page.waitForTimeout(1500);
  const items=page.locator('[data-inbox-item]');
  log('items rendered',await items.count());
  const t0=Date.now(); await items.nth(2).locator('button').first().click();
  await page.waitForTimeout(50); log('click->url',page.url(),Date.now()-t0,'ms');
  await page.screenshot({path:`${OUT}/now-1440-select.png`});
  for(const b of await page.locator('main button, [role=main] button').all()){const n=(await b.getAttribute('aria-label'))||(await b.getAttribute('title'));if(n)log('detail btn',n)}
  // scroll list to bottom to see paging
  const list=page.locator('[data-inbox-item]').first().locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]');
  for(let i=0;i<4;i++){await list.evaluate(e=>e.scrollTo(0,e.scrollHeight));await page.waitForTimeout(900);log('after scroll',i,await items.count());}
  await page.screenshot({path:`${OUT}/now-1440-bottom.png`});
  await browser.close();
}catch(e){log('ERR',e);await browser.close();}
