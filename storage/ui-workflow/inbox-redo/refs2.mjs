// Vòng tham khảo 2: mở từng trang ở cỡ đầy đủ. node storage/ui-workflow/inbox-redo/refs2.mjs <tên-lọc...>
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const OUT='storage/ui-workflow/inbox-redo/refs2/disc';
fs.mkdirSync(OUT,{recursive:true});
const only=process.argv.slice(2);
const T=[
 ['dribbble-inbox','https://dribbble.com/search/inbox'],
 ['dribbble-notif-center','https://dribbble.com/search/notification-center'],
 ['dribbble-approval','https://dribbble.com/search/approval-dashboard'],
 ['dribbble-task-inbox','https://dribbble.com/search/task-inbox'],
 ['behance-inbox','https://www.behance.net/search/projects?search=inbox%20ui'],
 ['mobbin','https://mobbin.com/discover/apps/web/latest'],
 ['refero','https://refero.design/'],
 ['saasframe','https://www.saasframe.io/'],
 ['nicelydone','https://nicelydone.club/'],
 ['pageflows','https://pageflows.com/'],
 ['landbook','https://land-book.com/'],
 ['godly','https://godly.website/'],
 ['linear-inbox','https://linear.app/features'],
 ['superhuman','https://superhuman.com/'],
 ['height','https://height.app/'],
 ['front','https://front.com/'],
 ['missive','https://missiveapp.com/'],
 ['attio','https://attio.com/'],
 ['plane','https://plane.so/'],
 ['untitledui','https://www.untitledui.com/'],
 ['shadcn-blocks','https://ui.shadcn.com/blocks'],
 ['shadcn-mail','https://ui.shadcn.com/examples/mail'],
 ['tailwindui','https://tailwindcss.com/plus/ui-blocks/application-ui/lists/stacked-lists'],
 ['slack-activity','https://slack.com/features'],
].filter(([n])=>!only.length||only.some(o=>n.includes(o)));
const browser=await chromium.launch();
try{
for(const [name,url] of T){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();
  try{
    const r=await page.goto(url,{waitUntil:'domcontentloaded',timeout:40000});
    await page.waitForTimeout(4500);
    for(const l of ['Accept all','Accept All','Accept','I agree','Got it','Allow all']){const b=page.getByRole('button',{name:l,exact:true}).first();if(await b.isVisible().catch(()=>false))await b.click().catch(()=>{});}
    await page.waitForTimeout(500);
    await page.screenshot({path:`${OUT}/${name}.png`});
    const links=await page.$$eval('a[href]',as=>as.map(a=>a.href));
    fs.writeFileSync(`${OUT}/${name}.links.txt`,[...new Set(links)].join('\n'));
    console.log(name,r?.status(),(await page.title()).slice(0,70),links.length);
  }catch(e){console.log(name,'FAILED',String(e).slice(0,100));}
  await ctx.close();
}
}finally{await browser.close();}
