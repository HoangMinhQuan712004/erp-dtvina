// Reference pass for the Inbox redo: public product pages and design galleries (1440 full page clip, plus 390 first screen),
// and ERPNext's Notification Log, ToDo and Workflow Action (read only). Run from the erp2 root: node storage/ui-workflow/inbox-redo/refs.mjs [name]
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const OUT='storage/ui-workflow/inbox-redo/refs';
fs.mkdirSync(OUT,{recursive:true});
const only=process.argv.slice(2);
const targets=[
 ['01-linear-inbox','https://linear.app/docs/inbox'],
 ['02-github-notifications','https://docs.github.com/en/subscriptions-and-notifications/how-tos/viewing-and-triaging-notifications/managing-notifications-from-your-inbox'],
 ['03-shadcn-mail','https://ui.shadcn.com/examples/mail'],
 ['04-superhuman-split-inbox','https://superhuman.com/'],
 ['05-front-inbox','https://front.com/product/shared-inbox'],
 ['06-slack-activity','https://slack.com/help/articles/360036019414-Use-the-Activity-view-in-Slack'],
 ['07-notion-inbox','https://www.notion.com/help/updates-and-notifications'],
 ['08-dribbble-inbox','https://dribbble.com/search/inbox-notifications'],
 ['09-dribbble-approval-mobile','https://dribbble.com/search/approval-inbox'],
].filter(([n])=>!only.length||only.some(o=>n.includes(o)));
const browser=await chromium.launch();
try{
for(const [name,url] of targets){
  for(const [suffix,viewport] of [['',{width:1440,height:1000}],['-390',{width:390,height:844}]]){
    const ctx=await browser.newContext({viewport});const page=await ctx.newPage();
    try{
      const r=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
      await page.waitForTimeout(5000);
      for(const l of ['Accept all','Accept All','Accept','I agree','Got it','Allow all','Reject all','Reject All']){const b=page.getByRole('button',{name:l,exact:true}).first();if(await b.isVisible().catch(()=>false))await b.click().catch(()=>{});}
      await page.waitForTimeout(800);
      await page.screenshot({path:`${OUT}/${name}${suffix}.png`,fullPage:suffix==='',...(suffix===''?{clip:{x:0,y:0,width:1440,height:2600}}:{})});
      console.log(name+suffix,r?.status(),(await page.title()).slice(0,80));
    }catch(e){console.log(name+suffix,'FAILED',String(e).slice(0,120));}
    await ctx.close();
  }
}
}finally{await browser.close();}
