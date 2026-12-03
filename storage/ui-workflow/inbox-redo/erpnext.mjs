// ERPNext (read only): Notification Log, ToDo and Workflow Action list/detail at 1440 and the notification dropdown. Credentials read, never printed.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const rows=fs.readFileSync('/root/jobs/erpnext/.local-dev/demo_users.txt','utf8').split('\n')[2].trim().split(/\s+/);
const [FU,FP]=rows;
const OUT='storage/ui-workflow/inbox-redo/refs';
const browser=await chromium.launch();
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();
  const r=await page.request.post('http://127.0.0.1:8090/api/method/login',{form:{usr:FU,pwd:FP}});console.log('login',r.status());
  for(const [n,u] of [['10-erpnext-notification-log','/app/notification-log'],['11-erpnext-todo','/app/todo'],['12-erpnext-workflow-action','/app/workflow-action']]){
    await page.goto('http://127.0.0.1:8090'+u,{waitUntil:'networkidle',timeout:60000});await page.waitForTimeout(2000);
    await page.screenshot({path:`${OUT}/${n}.png`});console.log(n,page.url(),(await page.title()));
    console.log((await page.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,300));
  }
  await page.goto('http://127.0.0.1:8090/app',{waitUntil:'networkidle'});await page.waitForTimeout(1500);
  await page.locator('.dropdown-notifications .nav-link, .notifications-icon').first().click().catch(e=>console.log('bell?',String(e).slice(0,80)));
  await page.waitForTimeout(1500);await page.screenshot({path:`${OUT}/13-erpnext-bell.png`});
}catch(e){console.log('ERR',String(e).slice(0,200))}finally{await browser.close();}
