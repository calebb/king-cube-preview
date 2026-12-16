const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const widths=[320,375,390,430,599,600,699,700,739,740,767,768,779,780,999,1000,1079,1080,1280,1440,1920];
const routes=[['/','Home'],['/ice','Ice lineup'],['/ice/cube','Product detail'],['/ice/high-cube','Product detail'],['/ice/crown','Product detail'],['/ice/collins','Product detail'],['/ice/sphere','Product detail'],['/club','The Club'],['/about','About'],['/restaurants','Restaurant guide'],['/learn','Learn'],['/account','Home'],['/ops','Home']];
(async()=>{
 const base=process.env.PREVIEW_URL;
 assert(base&&base.startsWith('https://'));
 fs.mkdirSync('evidence',{recursive:true});
 const browser=await chromium.launch({headless:true});
 const results=[];
 try {
  for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   for(const [route,label]of routes){
    // A changed query forces a document request. Hash-only navigation legitimately returns null.
    const response=await page.goto(base+'?check='+encodeURIComponent(route)+'#'+route);
    assert(response&&response.ok(),'HTTP failed: '+route);
    await page.locator('[data-kc-root]').waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.getElementById('kc-boot'));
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
    assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT&&window.KC_DATA.STAFF.length===0&&window.KC_DATA.PRICING_RULES.length===0));
    assert.equal(await page.locator('[data-screen-label="Account"],[data-screen-label="Operations"]').count(),0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+width+' '+route);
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
   assert.deepEqual(errors,[]);
   await context.close();
  }
 } finally {
  fs.writeFileSync('evidence/results.json',JSON.stringify({url:base,commit:process.env.GITHUB_SHA,widths,results},null,2));
  await browser.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
