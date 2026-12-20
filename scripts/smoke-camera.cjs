// Uçtan uca duman testi: sentetik kamera (mavi robot, kırmızı kutu, yeşil istasyon) + gerçek WebSocket telemetrisi.
// Kullanım: npm run dev (ayrı terminal) → node scripts/smoke-camera.cjs. Fiziksel cihaz testi değildir.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {WebSocketServer}=require('ws');const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:8767});
 server.on('connection',s=>{let seq=0;const t0=Date.now();const send=()=>s.send(JSON.stringify({seq:++seq,tilt:1.2,chg:Date.now()-t0>4000?1:0,bat:78,cmd:'FWD'}));send();const timer=setInterval(send,1000);s.on('close',()=>clearInterval(timer));});
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  // 640×480 görüntü; mavi işaret 80 px geniş = 10 cm → işleme tuvalinde (320 px) 40 px = 4 px/cm.
  window.__robotX=80;window.__dropBox=false;
  navigator.mediaDevices.getUserMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const g=c.getContext('2d');
   const draw=()=>{g.fillStyle='#606060';g.fillRect(0,0,640,480);const x=window.__robotX;g.fillStyle='rgb(30,80,230)';g.fillRect(x,240,80,60);g.fillStyle='rgb(230,20,20)';g.fillRect(x+20,window.__dropBox?300:200,40,40);g.fillStyle='rgb(20,200,60)';g.fillRect(520,380,60,60);};
   draw();setInterval(draw,40);return c.captureStream(25);};
 });
 await page.goto('http://localhost:5173');
 await page.getByRole('button',{name:'Kurulum',exact:true}).click();
 await page.locator('#endpoint').fill('ws://localhost:8767');await page.locator('#connect').click();
 await page.waitForFunction(()=>document.getElementById('telemetry-text').textContent.startsWith('Eğim: 1.2°'));
 await page.getByRole('button',{name:'Test',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('ready-vision').textContent==='Robot görünüyor');
 console.log('ölçek rozeti:',await page.locator('#ready-calibration').innerText());
 // Yönlendirme: 400 px (işleme tuvalinde 200 px) / 4 px/cm = 50 cm → KALDI beklenir.
 await page.locator('[data-task=direction]').click();await page.locator('#start').click();
 for(let x=80;x<=480;x+=40){await page.evaluate(v=>window.__robotX=v,x);await page.waitForTimeout(80);}
 await page.waitForTimeout(600);
 console.log('yön:',await page.locator('#direction').innerText(),'| mesafe:',await page.locator('#distance').innerText());
 await page.locator('#stop').click();
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Rapor ve video'));
 const r1=await page.locator('#result h2').innerText();console.log('yönlendirme:',r1);assert.match(r1,/^KALDI \(Mesafe: 0\.5\d m/);
 // Kutu düşmesi: test hemen KALDI ile biter.
 await page.evaluate(()=>window.__robotX=80);await page.waitForTimeout(800);
 await page.locator('[data-task=balance]').click();await page.locator('#start').click();await page.waitForTimeout(700);
 await page.evaluate(()=>window.__dropBox=true);
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Rapor ve video'),{},{timeout:10000});
 const r2=await page.locator('#result h2').innerText();console.log('kutu düşmesi:',r2);assert.equal(r2,'KALDI (İlaç Kutusu Düştü)');
 await page.evaluate(()=>window.__dropBox=false);
 // Şarj: istasyona yaklaş + chg=1 (simülatör 4 sn sonra 1 gönderir).
 await page.locator('[data-task=charge]').click();await page.locator('#start').click();
 for(let x=80;x<=480;x+=40){await page.evaluate(v=>window.__robotX=v,x);await page.waitForTimeout(80);}
 await page.waitForTimeout(1500);await page.locator('#stop').click();
 await page.waitForFunction(()=>document.getElementById('result').querySelector('h2')?.textContent.includes('Bölge')||document.getElementById('result').querySelector('h2')?.textContent.startsWith('GEÇTİ'));
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Rapor ve video'));
 const r3=await page.locator('#result h2').innerText();console.log('şarj:',r3);assert.equal(r3,'GEÇTİ (Bölge + chg=1 Doğrulandı)');
 assert.match(await page.locator('#result pre').innerText(),/SHA-256 IMZA:\n[0-9a-f]{64}/);
 fs.mkdirSync('output',{recursive:true});await page.screenshot({path:'output/mobile-preview.png',fullPage:true});
 await page.getByRole('button',{name:/Test kayıtları/}).click();
 assert.equal(await page.locator('.report-row').count(),3);
 await page.getByRole('button',{name:'Doğrula',exact:true}).first().click();
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('tutarlı'));
 assert.equal(await page.getByRole('button',{name:'Video',exact:true}).count(),3);
 // Silme: iki adımlı onay, kalan kayıtlar doğrulanmaya devam eder.
 await page.getByRole('button',{name:'Sil',exact:true}).nth(1).click();
 await page.getByRole('button',{name:'Vazgeç',exact:true}).click();assert.equal(await page.locator('.report-row').count(),3);
 await page.getByRole('button',{name:'Sil',exact:true}).nth(1).click();await page.getByRole('button',{name:'Evet, sil',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.report-row').length===2);
 for(const i of [0,1]){await page.getByRole('button',{name:'Doğrula',exact:true}).nth(i).click();await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('tutarlı'));await page.evaluate(()=>document.getElementById('notice').textContent='');}
 assert.equal(await page.locator('#count').innerText(),'2');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Mobil yatay taşma');
 assert.deepEqual(errors,[]);console.log('PASS: sentetik kamera + gerçek WebSocket → yönlendirme KALDI, kutu düşmesi KALDI, şarj GEÇTİ, rapor imzası ve video özeti doğrulandı.');
 }finally{await browser.close();for(const s of server.clients)s.terminate();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
