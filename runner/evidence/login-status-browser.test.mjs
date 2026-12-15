import test from 'node:test';
import {chromium,expect} from '@playwright/test';
import {asset,prod} from './login-status.mjs';
test('Login status browser',async()=>{
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({serviceWorkers:'block'});
    const live=!!process.env.PANDORA_TARGET_URL;
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==new URL(prod).origin||route.request().method()!=='GET')return route.abort();
      if(live)return route.continue();
      const file=url.pathname.slice(1)||'index.html';
      if(!['index.html','runtime-config.js','api.js','app.js','styles.css'].includes(file))return route.abort();
      let body=await asset(file);
      if(file==='runtime-config.js')body=body.replace(/enabled:\s*false/,'enabled: true');
      return route.fulfill({contentType:file.endsWith('html')?'text/html':file.endsWith('css')?'text/css':'application/javascript',body});
    });
    await page.goto(prod);
    await expect(page.getByRole('status').and(page.locator('#loginStateCopy'))).toContainText('Sign in with Microsoft');
    await expect(page.getByRole('button',{name:'Sign in with Microsoft'})).toBeVisible();
  }finally{await browser.close();}
});
