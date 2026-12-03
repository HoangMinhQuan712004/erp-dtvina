// Mở từng shot Dribbble, chụp trang và tải ảnh og:image (bản lớn). node ... 
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const OUT='storage/ui-workflow/inbox-redo/refs2/dribbble';fs.mkdirSync(OUT,{recursive:true});
const S=`27889652-Approvly-Notification-Center-for-Approvals-B2B-SaaS
27829531-Notification-panel-Untitled-UI
27545315-SMART-PRIORITY-INBOX
26274347-Inbox-Task-Assignments-with-Status-Updates
25928281-Flowrite-Task-Management-Dashboard-Inbox-UI
27549910-Minimal-task-manager-Inbox-view
27804386-Expense-Approval-dashboard
27681468-Workzlow-Workspace-Workflow-and-Approval-Dashboard
26058477-Productivity-Web-App-Inbox-Task-Detail-for-Team-Collaboration
27072462-Workel-Smart-Notification-Center-UI
26152656-Notification-Center-page-for-a-saas-app
27824768-CRM-Unified-Inbox-Dashboard-UI-UX-for-Property-Managers
15451651-Superhuman-Split-Your-Inbox
27098075-Notification-Center
27816043-AI-Powered-SaaS-Dashboard-Inbox-Task-Management
24005759-Gmail-Redesign-Inbox`.split('\n');
const browser=await chromium.launch();
try{for(const s of S){const id=s.split('-')[0];
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}});const page=await ctx.newPage();
 try{const r=await page.goto('https://dribbble.com/shots/'+s,{waitUntil:'domcontentloaded',timeout:40000});await page.waitForTimeout(3500);
  const og=await page.$eval('meta[property="og:image"]',e=>e.content).catch(()=>null);
  await page.screenshot({path:`${OUT}/${id}-page.png`});
  let size='';if(og){const res=await page.request.get(og.replace(/\?.*$/,'')+'?resize=1600x1200&vertical=center');const b=await res.body();const ext=(res.headers()['content-type']||'').includes('png')?'png':(res.headers()['content-type']||'').includes('gif')?'gif':'jpg';fs.writeFileSync(`${OUT}/${id}.${ext}`,b);size=ext+' '+b.length}
  console.log(id,r?.status(),size,(await page.title()).slice(0,60));
 }catch(e){console.log(id,'FAILED',String(e).slice(0,90));}
 await ctx.close();}}finally{await browser.close();}
