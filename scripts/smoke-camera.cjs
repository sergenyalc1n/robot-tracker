const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {WebSocketServer}=require('ws');const assert=require('node:assert/strict');
(async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:8766});
 server.on('connection',s=>{let seq=0;const send=()=>s.send(JSON.stringify({v:1,seq:seq++,batteryPct:78,tiltDeg:.5,charging:false}));send();const timer=setInterval(send,1000);s.on('close',()=>clearInterval(timer));});
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;const ctx=canvas.getContext('2d');let tick=0;
   const draw=()=>{ctx.fillStyle='#142b22';ctx.fillRect(0,0,640,360);ctx.fillStyle='#00dddd';ctx.fillRect(345,175,16,16);ctx.fillStyle='#dddd00';ctx.fillRect(285,175,16,16);ctx.fillStyle='#dd00dd';ctx.fillRect(315,175,16,16);ctx.fillStyle=tick++%2?'#000':'#111';ctx.fillRect(0,0,2,2);};draw();setInterval(draw,80);return canvas.captureStream(12);};
 });
 await page.goto('http://localhost:5173');await page.getByRole('button',{name:'Kurulum',exact:true}).click();
 await page.locator('#endpoint').fill('ws://localhost:8766');await page.locator('#connect').click();await page.locator('#open-camera').click();
 await page.locator('#calibrate').click();const box=await page.locator('#overlay').boundingBox();
 for(const [x,y]of [[.05,.05],[.95,.05],[.95,.95],[.05,.95],[.75,.5],[.85,.8]])await page.locator('#overlay').click({position:{x:x*box.width,y:y*box.height}});
 await page.waitForFunction(()=>document.getElementById('motion').textContent==='Statik denge');await page.locator('#start').click();
 await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Rapor ve kanıt'),{},{timeout:40000});
 assert.match(await page.locator('#result').innerText(),/^GEÇTİ/);
 await page.getByRole('button',{name:/Test kayıtları/}).click();assert.equal(await page.getByRole('button',{name:'Video',exact:true}).count(),1);
 await page.getByRole('button',{name:'Doğrula',exact:true}).click();await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('tutarlı'));
 assert.deepEqual(errors,[]);console.log('PASS: synthetic camera stream + real WebSocket -> calibration -> 30 s recording -> passed report -> video hash verification. Not physical-device QA.');
 }finally{await browser.close();for(const s of server.clients)s.terminate();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
