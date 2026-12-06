// node owner-shot.cjs <tag> <outdir> : the owner's screen (draft sales invoice, drawer expanded, 1780x914) before/after.
const {open,BASE}=require('./lib.cjs');
const path=require('path');
(async()=>{
 const [tag,out]=process.argv.slice(2);
 const {browser,page}=await open({width:1780,height:914});
 try{
  await page.goto(`${BASE}/sales/sales-invoices`);
  await page.getByText('HDB-2026-01030').first().click();
  await page.waitForSelector('[data-slot=doc-lines]',{timeout:30000});
  await page.waitForTimeout(1500);
  const labels=await page.evaluate(()=>[...document.querySelectorAll('[role=dialog] button')].slice(0,3).map(b=>b.getAttribute('aria-label')));
  console.log('buttons',JSON.stringify(labels));
  const expand=page.locator('[role=dialog] button[aria-label*="ộng"], [role=dialog] button[aria-label*="xpand"]').first();
  if (await expand.count()) { await expand.click(); await page.waitForTimeout(1200); }
  await page.screenshot({path:path.join(out,`owner-hdb-01030-1780-${tag}.png`)});
  // the same, with the line's panel open
  await page.locator('[data-doc-select]').first().click();
  await page.waitForTimeout(800);
  await page.screenshot({path:path.join(out,`owner-hdb-01030-1780-panel-${tag}.png`)});
 } finally{await browser.close();}
})();
