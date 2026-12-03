// Interactive walk-through of the Inbox with the test account (1440). Logs each step. Run from the erp2 root.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^["']|["']$/g,'')]}));
const APP=(env.APP_URL||'http://127.0.0.1:13100/main').replace(/\/$/,'');
const OUT='storage/ui-workflow/inbox-redo';
const log=(...a)=>console.log(...a);
const browser=await chromium.launch();
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  await page.request.post(`${APP}/api/auth/sign-in/username`,{data:{username:env.E2E_EMAIL,password:env.E2E_PASSWORD},headers:{origin:new URL(APP).origin}});
  await page.goto(`${APP}/`,{waitUntil:'networkidle'}); await page.waitForTimeout(800);
  await page.getByRole('button',{name:/Thông báo, /}).click(); await page.waitForTimeout(1200);
  await page.screenshot({path:`${OUT}/now-1440-bell.png`});
  log('BELL:',(await page.locator('[role=dialog],[data-slot=popover-content]').first().innerText()).replace(/\n+/g,' | ').slice(0,500));
  await page.keyboard.press('Escape');
  await page.goto(`${APP}/inbox?view=todo`,{waitUntil:'networkidle'}); await page.waitForTimeout(1500);
  await page.screenshot({path:`${OUT}/now-1440-todo.png`});
  log('TODO:',(await page.locator('main, body').first().innerText()).replace(/\n+/g,' | ').slice(0,900));
  // kind filter
  await page.getByRole('combobox').first().click(); await page.waitForTimeout(500);
  await page.screenshot({path:`${OUT}/now-1440-kind.png`});
  log('KINDS:',(await page.getByRole('option').allInnerTexts()).join(' / '));
  await browser.close();
}catch(e){log('ERR',e);await browser.close();}
