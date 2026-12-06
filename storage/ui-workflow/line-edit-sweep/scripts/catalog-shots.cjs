const {open,BASE}=require('./lib.cjs');const path=require('path');
const out=process.argv[2];
const SCREENS=[['price-list','/sales/price-lists/new'],['item','/sales/items/new'],['sales-tax-template','/accounting/sales-tax-templates/new'],['journal-template','/accounting/journal-entry-templates/new']];
(async()=>{
 for (const w of [1440,1024]) {
  const {browser,page}=await open({width:w,height:900});
  page.on('dialog',d=>d.accept());
  try{
   for (const [id,p] of SCREENS){
    try{
     await page.goto(BASE+p);await page.waitForTimeout(2500);
     // add a line in the first table that has an add button
     const add=page.locator('[data-part=add]').first();
     if(await add.count()){await add.click();await page.waitForTimeout(800);}
     const gear=page.locator('[data-line-columns]').first();
     if(!(await gear.count())){console.log(id,w,'no editing header (cards or no table)');await page.screenshot({path:path.join(out,`cat-${id}-${w}-nogear.png`)});continue;}
     await gear.scrollIntoViewIfNeeded();
     const grid=page.locator('[data-column-grid]').first();
     const gb=await gear.boundingBox();const tb=await grid.boundingBox();
     console.log(id,w,'gear right gap',Math.round(tb.x+tb.width-gb.x-gb.width),'left gap',Math.round(gb.x-tb.x));
     await grid.locator('xpath=..').screenshot({path:path.join(out,`cat-${id}-${w}-table.png`)});
     // drag the first column's edge by 40
     const edge=page.locator('[data-line-col] [data-doc-resize]').nth(1);
     if(await edge.count()){const e=await edge.boundingBox();
       const col=page.locator('[data-line-col]').nth(1);const before=(await col.boundingBox()).width;
       await page.mouse.move(e.x+e.width/2,e.y+e.height/2);await page.mouse.down();await page.mouse.move(e.x+e.width/2+40,e.y+e.height/2,{steps:6});await page.mouse.up();
       const after=(await col.boundingBox()).width;console.log(id,w,'drag',Math.round(before),'->',Math.round(after));
       await page.waitForTimeout(1000);}
     await gear.click();await page.waitForTimeout(700);
     await page.screenshot({path:path.join(out,`cat-${id}-${w}-dialog.png`)});
     // reset so the next run starts clean
     await page.getByRole('button',{name:/Về mặc định/}).click();await page.waitForTimeout(900);
    }catch(e){console.log(id,w,'ERR',e.message.slice(0,100));}
   }
  } finally{await browser.close();}
 }
})();
