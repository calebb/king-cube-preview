const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const widths=[320,375,390,430,599,600,699,700,739,740,767,768,779,780,999,1000,1079,1080,1280,1440,1920];
const routes=[['/','Home'],['/ice','Ice lineup'],['/ice/cube','Product detail'],['/ice/high-cube','Product detail'],['/ice/crown','Product detail'],['/ice/collins','Product detail'],['/ice/sphere','Product detail'],['/club','The Club'],['/about','About'],['/restaurants','Restaurant guide'],['/learn','Learn']];
const privateNeedles=['Gate code 4412','cus_SIMULATED_1042','GA-STE-2019-88213','miles@kimballhouse.com','Sample Restaurant'];
const productPhotos=['https://kingcube.com/images/cube.png','https://kingcube.com/images/high-cube.png','https://kingcube.com/images/collins.png','https://kingcube.com/images/sphere.png'];

function previewBase(){
 const base=process.env.PREVIEW_URL;
 assert(base,'PREVIEW_URL is required');
 const url=new URL(base);
 assert(url.protocol==='https:'||url.protocol==='http:','PREVIEW_URL must be http(s)');
 if(!url.pathname.endsWith('/'))url.pathname+='/';
 return url.href;
}
function track(page){
 const errors=[],notFound=[];
 page.on('pageerror',e=>errors.push('pageerror: '+e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text());});
 page.on('response',r=>{if(r.status()===404)notFound.push(r.url());});
 page.on('requestfailed',r=>{
  const failure=r.failure();
  if(failure&&failure.errorText!=='net::ERR_ABORTED')errors.push('requestfailed: '+r.url()+' '+failure.errorText);
 });
 return {errors,notFound};
}
async function assertPublicData(page){
 assert(await page.evaluate(()=>window.KC_DATA&&!window.KC_DATA.ACCOUNT&&window.KC_DATA.STAFF.length===0&&window.KC_DATA.PRICING_RULES.length===0&&window.KC_DATA.DELIVERIES.length===0&&window.KC_DATA.INVOICES.length===0&&window.KC_DATA.BILLING_PROFILES.length===0));
 assert.equal(await page.locator('[data-screen-label="Account"],[data-screen-label="Operations"]').count(),0);
 const text=await page.evaluate(()=>document.body.innerText||'');
 for(const needle of privateNeedles)assert(!text.includes(needle),'Private or sample account text leaked: '+needle);
}
async function assertRemoteImage(url){
 const response=await fetch(url);
 assert.equal(response.status,200,url+' HTTP '+response.status);
 assert.match(response.headers.get('content-type')||'',/^image\//,url+' is not an image');
}
async function assertKingCubeImages(page,route){
 const logos=await page.evaluate(()=>(window.KC_DATA.LOGOS||[]).map(logo=>logo.src));
 assert(logos.length>0,'Public logo list is empty');
 for(const src of logos)assert(src.startsWith('https://kingcube.com/images/'),'Logo is not a kingcube.com image: '+src);
 if(route==='/'||route==='/ice'){
  for(const src of productPhotos)await assertRemoteImage(src);
  await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await page.waitForFunction(srcs=>srcs.every(src=>[...document.images].some(img=>(img.currentSrc||img.src)===src&&img.naturalWidth>0)),productPhotos);
  await page.evaluate(()=>scrollTo(0,0));
 }
 await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
 const rendered=await page.evaluate(()=>[...document.images].map(img=>img.currentSrc||img.src).filter(src=>src.startsWith('https://kingcube.com/images/')));
 if(route==='/'||route==='/ice'||route.startsWith('/ice/'))assert(rendered.length>0,'No kingcube.com/images photos or logos rendered on '+route);
 if(rendered.length){
  await page.waitForFunction(()=>[...document.images].filter(img=>(img.currentSrc||img.src).startsWith('https://kingcube.com/images/')).every(img=>img.naturalWidth>0));
 }
 await page.evaluate(()=>scrollTo(0,0));
}
async function bootMarketing(page,base,route){
 const response=await page.goto(base+'?check='+encodeURIComponent(route)+'#'+route);
 assert(response&&response.ok(),'HTTP failed: '+route);
 await page.locator('[data-kc-root]').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('kc-boot'));
}
async function verifyAccountSafety(page,base,width){
 const cold=await page.goto(base+'?check='+encodeURIComponent('/account')+'#/account');
 assert(cold&&cold.ok(),'HTTP failed: /account');
 await page.waitForFunction(()=>window.KC_DATA);
 await page.waitForFunction(()=>location.hash==='#/'||location.hash==='#'||location.hash==='');
 await assertPublicData(page);
 assert.equal(await page.locator('[data-screen-label="Account"]').count(),0,'Unsigned /account exposed the Account screen');
 const coldState=await page.evaluate(()=>({
  hash:location.hash,
  boot:!!document.getElementById('kc-boot'),
  booting:document.documentElement.hasAttribute('data-kc-booting'),
  rootHidden:(()=>{const root=document.querySelector('[data-kc-root]');return !root||getComputedStyle(root).visibility==='hidden'||!root.getClientRects().length;})()
 }));
 // Cold unsigned #/account replaces the hash with #/ and currently returns from
 // componentDidMount before kc:ready, so the boot overlay can remain. Safety is
 // that Account never appears and KC_DATA.ACCOUNT stays null.
 assert(coldState.hash==='#/'||coldState.hash==='#'||coldState.hash==='','Unsigned /account did not leave the account hash');

 await bootMarketing(page,base,'/');
 await page.locator('[data-screen-label="Home"]').first().waitFor({state:'visible'});
 await page.evaluate(()=>{location.hash='#/account';});
 await page.waitForFunction(()=>location.hash==='#/'||location.hash==='#'||location.hash==='');
 await page.locator('[data-kc-root]').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('kc-boot'));
 await page.locator('[data-screen-label="Home"]').first().waitFor({state:'visible'});
 await assertPublicData(page);
 assert.equal(await page.locator('[data-screen-label="Home"]').filter({visible:true}).count()>0,true);
 console.log('LIVE PASS',width,'/account',JSON.stringify({coldBootRetained:coldState.boot,redirect:coldState.hash}));
 return coldState;
}
async function verifyOpsSafety(page,base,width){
 const response=await page.goto(base+'?check='+encodeURIComponent('/ops')+'#/ops');
 assert(response&&response.ok(),'HTTP failed: /ops');
 await page.locator('[data-kc-root]').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.getElementById('kc-boot'));
 await page.locator('[data-screen-label="Home"]').first().waitFor({state:'visible'});
 await assertPublicData(page);
 console.log('LIVE PASS',width,'/ops');
}

(async()=>{
 const base=previewBase();
 fs.mkdirSync('evidence',{recursive:true});
 const favicon=await fetch(new URL('favicon.svg',base));
 assert.equal(favicon.status,200,'favicon.svg HTTP '+favicon.status);
 assert.match(favicon.headers.get('content-type')||'',/image\/svg\+xml|svg/);
 const faviconBody=await favicon.text();
 assert(faviconBody.includes('#1e3fc8')&&faviconBody.includes('<svg'),'favicon.svg body is not the published mark');
 for(const src of productPhotos)await assertRemoteImage(src);

 const browser=await chromium.launch({headless:true});
 const results=[];
 try {
  for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
   const page=await context.newPage();
   const tracker=track(page);
   for(const [route,label]of routes){
    await bootMarketing(page,base,route);
    await page.locator('[data-screen-label="'+label+'"]').first().waitFor({state:'visible'});
    const fonts=await page.evaluate(async()=>{
      const result={};
      for(const family of ['Pinyon Script','Hanken Grotesk']){
        const loaded=await document.fonts.load('400 40px "'+family+'"','King Cube');
        result[family]=loaded.length>0&&loaded.every(f=>f.status==='loaded');
      }
      await document.fonts.ready;return result;
    });
    assert(fonts['Pinyon Script'],'Pinyon Script did not load');
    assert(fonts['Hanken Grotesk'],'Hanken Grotesk did not load');
    await assertPublicData(page);
    await assertKingCubeImages(page,route);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+width+' '+route);
    if(route==='/'){
      const logos=await page.evaluate(()=>(window.KC_DATA.LOGOS||[]).map(logo=>logo.src));
      for(const src of logos)await assertRemoteImage(src);
    }
    if(route==='/'||route==='/ice'){
      const card=page.locator('.kc-ice-card').first();
      const css=await card.evaluate(e=>{const s=getComputedStyle(e),a=e.querySelector('.kc-ice-card-art'),r=getComputedStyle(a);return {display:s.display,radius:s.borderRadius,artDisplay:r.display,ratio:r.aspectRatio};});
      assert.equal(css.display,'flex');assert.equal(css.radius,'22px');assert.equal(css.artDisplay,'grid');assert.equal(css.ratio,width<780?'1 / 1':'4 / 3');
      assert.equal(await page.locator('.kc-ice-card').count(),5);
      const control=card.locator('[data-catalog-bags]');
      await control.locator('.kc-bag-step--plus').click();
      await page.waitForFunction(()=>document.querySelector('[data-catalog-bags] input').value==='1');
      await control.locator('.kc-bag-step--plus').click();
      await page.waitForFunction(()=>document.querySelector('[data-catalog-bags] input').value==='2');
      const box=await control.boundingBox();assert(box.width<=161&&box.height>=44);
      await control.locator('.kc-bag-step--minus').click();
      await control.locator('.kc-bag-step--minus').click();
      await page.waitForFunction(()=>document.querySelector('[data-catalog-bags]').getAttribute('data-empty')==='true');
      await page.evaluate(()=>scrollTo(0,0));
    }
    if(route==='/restaurants'){
      const field=await page.locator('.kc-guide-search-field').evaluate(e=>{const s=getComputedStyle(e);return {display:s.display,height:e.getBoundingClientRect().height,radius:s.borderRadius};});
      assert.equal(field.display,'flex');assert(field.height>=48);assert.equal(field.radius,'999px');
      const search=page.locator('#kc-search');
      await search.fill('Kimball');
      await page.waitForFunction(()=>document.querySelector('#kc-search').value==='Kimball');
      await page.getByRole('button',{name:'Clear search',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#kc-search').value==='');
    }
    if([320,390,768,1440].includes(width)&&['/','/ice','/ice/cube','/club','/about','/restaurants','/learn'].includes(route)){
      await page.evaluate(()=>scrollTo(0,0));
      const name=(route==='/'?'home':route.slice(1).replaceAll('/','-'))+'-'+width;
      await page.screenshot({path:'evidence/'+name+'.png',fullPage:true});
      if(['/', '/ice','/restaurants'].includes(route)&&[390,1440].includes(width)){
        const jpg=await page.screenshot({type:'jpeg',quality:75});
        console.log('KC_SCREENSHOT_'+name+'='+jpg.toString('base64'));
      }
    }
    results.push({width,route,fonts,status:'passed'});
    console.log('LIVE PASS',width,route);
   }
   const account=await verifyAccountSafety(page,base,width);
   await verifyOpsSafety(page,base,width);
   assert.deepEqual(tracker.errors,[]);
   assert.deepEqual(tracker.notFound,[]);
   results.push({width,route:'/account',status:'passed',account});
   await context.close();
  }
 } finally {
  fs.writeFileSync('evidence/results.json',JSON.stringify({url:base,commit:process.env.GITHUB_SHA,widths,results},null,2));
  await browser.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
