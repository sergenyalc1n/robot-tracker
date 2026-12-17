const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173');
 await page.getByRole('button',{name:'Kurulum',exact:true}).click();
 await page.getByRole('button',{name:'Demo aç',exact:true}).click();
 await page.locator('[data-task=direction]').click();
 await page.waitForFunction(()=>document.getElementById('battery').textContent.includes('78'));
 await page.locator('#start').click();
 await page.waitForTimeout(5800);
 await page.locator('#stop').click();
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Rapor ve kanıt'));
 assert.match(await page.locator('#result').innerText(),/DEMO \/ GEÇTİ/);
 await page.getByRole('button',{name:/Test kayıtları/}).click();
 await page.getByRole('button',{name:'Doğrula',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('tutarlı'));
 await page.reload();
 await page.getByRole('button',{name:/Test kayıtları/}).click();
 assert.match(await page.locator('#report-list').innerText(),/DEMO.*Yönlendirme/);
 await page.getByRole('button',{name:'Canlı izleme',exact:true}).click();
 fs.mkdirSync('output',{recursive:true});
 await page.screenshot({path:'output/mobile-preview.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Mobile horizontal overflow');
 await page.setViewportSize({width:1366,height:1000});
 await page.getByRole('button',{name:'Kurulum',exact:true}).click();
 await page.getByRole('button',{name:'Demo aç',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('battery').textContent.includes('78'));
 await page.waitForTimeout(200);
 await page.screenshot({path:'output/desktop-preview.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: mobile demo -> passed report -> hash verification -> reload persistence; no overflow or JS errors.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

