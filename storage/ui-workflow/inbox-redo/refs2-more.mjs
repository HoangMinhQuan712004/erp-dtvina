import fs from 'node:fs';
import { chromium } from '@playwright/test';
const OUT='storage/ui-workflow/inbox-redo/refs2/products';fs.mkdirSync(OUT,{recursive:true});
const T=[['missive','https://missiveapp.com/',430],['superhuman','https://superhuman.com/',700],['nicelydone','https://nicelydone.club/',0],['pageflows','https://pageflows.com/',0]];
const browser=await chromium.launch();
try{for(const [n,u,y] of T){const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();
 try{await page.goto(u,{waitUntil:'domcontentloaded',timeout:40000});await page.waitForTimeout(3500);
  for(const l of ['I understand','Accept all','Accept All']){const b=page.getByRole('button',{name:l}).first();if(await b.isVisible().catch(()=>false))await b.click().catch(()=>{});}
  await page.evaluate(y=>window.scrollTo(0,y),y);await page.waitForTimeout(2500);
  await page.screenshot({path:`${OUT}/${n}.png`});console.log(n,'ok');
 }catch(e){console.log(n,'FAILED',String(e).slice(0,80));}await ctx.close();}}finally{await browser.close();}
