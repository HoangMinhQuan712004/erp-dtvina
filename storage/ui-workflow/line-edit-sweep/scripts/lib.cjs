const fs = require('fs');
const { chromium } = require('/root/jobs/erp2/node_modules/@playwright/test');
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(l=>/^[A-Z_0-9]+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
const BASE = process.env.BASE || 'https://erpc.superbai.io/main';
async function open({width=1440,height=900,dark=false,touch=false}={}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({locale:'vi-VN',colorScheme:dark?'dark':'light',viewport:{width,height},hasTouch:touch,isMobile:false});
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(u=>!u.pathname.endsWith('/login'),{timeout:60000});
  return {browser,context,page};
}
module.exports = {open,BASE,env};
