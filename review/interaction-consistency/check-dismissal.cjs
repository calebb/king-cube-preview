const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function boot(page,base,route='/ice'){
 const url=new URL(base);url.hash=route;await page.goto(url.href);
 await page.locator('[data-kc-root]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('kc-boot'));await page.evaluate(()=>document.fonts.ready);
}
async function route(page,path){await page.evaluate(p=>location.hash='#'+p,path);await page.waitForTimeout(180);}
async function openSignIn(page){
 const entry=page.getByRole('button',{name:'Sign in or open an account',exact:true});
 await entry.click();
 const auth=page.locator('[data-dlg="signin"]');
 await auth.waitFor({state:'visible'});
 assert.equal(await auth.getAttribute('aria-modal'),'true');
 assert(await auth.getByRole('textbox',{name:'Email',exact:true}).isVisible(),'Sign-in email field missing');
 assert.equal(await page.locator('[data-screen-label="Account"]').count(),0,'Opening sign-in exposed Account');
 assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT),'Opening sign-in installed account data');
 return {entry,auth};
}
async function scrimPoint(dialog,page){
 const box=await dialog.boundingBox();assert(box,'Missing modal');
 const panel=await dialog.locator(':scope > .kc-customer-panel, :scope > div').first().boundingBox();
 if(panel&&panel.x<=box.x+1&&panel.y<=box.y+1&&panel.width>=box.width-2&&panel.height>=box.height-2)return null;
 return {x:box.x+2,y:box.y+2};
}
async function tapOutside(page,dialog,touch){
 const point=await scrimPoint(dialog,page);assert(point,'No exposed scrim');if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
}
async function closeDrawer(page,drawer,phone,touch){
 if(await drawer.getByRole('button',{name:'Close order',exact:true}).isVisible().catch(()=>false)){
  await drawer.getByRole('button',{name:'Close order',exact:true}).click();
 }else{
  const scrim=page.locator('[data-overlay-backdrop="drawer"]');
  const r=await scrim.boundingBox();assert(r,'Missing drawer scrim');
  if(phone&&touch)await page.touchscreen.tap(r.x+2,r.y+2);else await page.mouse.click(r.x+2,r.y+2);
 }
 await drawer.waitFor({state:'hidden'});
}
async function checkDismissal(browser,base,snap,{widths=[320,390,768,1440],touch=true}={}){
 const results=[];
 for(const width of widths){
  const phone=width<600,context=await browser.newContext({viewport:{width,height:phone?568:900},hasTouch:phone&&touch,reducedMotion:'reduce'}),page=await context.newPage();
  try{
   await boot(page,base);
   const {entry,auth}=await openSignIn(page);
   await snap(page,'signin-after-'+width);
   await auth.getByRole('heading').click();assert(await auth.isVisible(),'Inside click closed sign-in');
   const box=await auth.locator(':scope > .kc-customer-panel').boundingBox(),point=await scrimPoint(auth,page);
   await page.mouse.move(box.x+box.width/2,box.y+30);await page.mouse.down();await page.mouse.move(point.x,point.y);await page.mouse.up();assert(await auth.isVisible(),'Inside-to-outside drag closed sign-in');
   await tapOutside(page,auth,phone&&touch);await auth.waitFor({state:'hidden'});assert(await entry.evaluate(e=>e===document.activeElement),'Sign-in focus did not return after backdrop');

   await entry.click();await auth.waitFor({state:'visible'});
   await page.keyboard.press('Escape');await auth.waitFor({state:'hidden'});
   assert(await entry.evaluate(e=>e===document.activeElement),'Sign-in focus did not return after Escape');

   await entry.click();await auth.waitFor({state:'visible'});
   await auth.getByRole('button',{name:'Close',exact:true}).click();await auth.waitFor({state:'hidden'});
   assert(await entry.evaluate(e=>e===document.activeElement),'Sign-in focus did not return after Close');

   await entry.click();await auth.getByRole('textbox',{name:'Email',exact:true}).fill('typed@example.test');await tapOutside(page,auth,phone&&touch);
   const confirm=page.locator('[data-dlg="confirm"]');await confirm.waitFor({state:'visible'});await tapOutside(page,confirm,phone&&touch);await confirm.waitFor({state:'hidden'});
   assert.equal(await auth.getByRole('textbox',{name:'Email',exact:true}).inputValue(),'typed@example.test','Dismissed confirmation lost input');
   await page.keyboard.press('Escape');await confirm.waitFor({state:'visible'});
   await confirm.getByRole('button',{name:'Keep editing',exact:true}).click();await confirm.waitFor({state:'hidden'});
   assert.equal(await auth.getByRole('textbox',{name:'Email',exact:true}).inputValue(),'typed@example.test');
   await tapOutside(page,auth,phone&&touch);await confirm.getByRole('button',{name:'Discard details',exact:true}).click();await auth.waitFor({state:'hidden'});
   assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT),'Dirty sign-in dismissal installed account data');
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'signin'}));

   if(phone){
    const openMenu=page.getByRole('button',{name:'Open menu',exact:true});
    await openMenu.click();
    const mobile=page.locator('[data-dlg="mobileMenu"]');await mobile.waitFor({state:'visible'});
    await page.keyboard.press('Escape');await mobile.waitFor({state:'hidden'});
    assert(await openMenu.evaluate(e=>e===document.activeElement),'Mobile menu focus did not return after Escape');
    await openMenu.click();await mobile.waitFor({state:'visible'});
    await page.getByRole('button',{name:'Close menu',exact:true}).click();await mobile.waitFor({state:'hidden'});
    assert(await openMenu.evaluate(e=>e===document.activeElement),'Mobile menu focus did not return after Close');
    console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'mobile-menu'}));
   }

   const guest=page.getByRole('button',{name:'Guest, account menu',exact:true});
   if(await guest.isVisible().catch(()=>false)){
    await guest.click();
    const menu=page.getByRole('menu').filter({visible:true}).first();
    if(await menu.isVisible().catch(()=>false)){
     await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
     await guest.click();await menu.waitFor({state:'visible'});
     if(phone&&touch)await page.touchscreen.tap(2,2);else await page.mouse.click(2,2);
     await menu.waitFor({state:'hidden'});
     console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'guest-menu'}));
    }
   }

   await route(page,'/ice');
   await page.getByRole('button',{name:'Add a bag of King Cube',exact:true}).click();
   const review=page.getByRole('button',{name:/^(Review order|View 1 bag|1 bag)(\s|$)/}).filter({visible:true}).first();
   await review.click();
   const drawer=page.locator('[data-dlg="drawer"]');await drawer.waitFor({state:'visible'});
   await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
   assert.equal(await page.locator('.kc-ice-grid input[data-qty-id="cube"]').inputValue(),'1','Escape from review lost its bag');

   await review.click();await drawer.waitFor({state:'visible'});
   const scrim=page.locator('[data-overlay-backdrop="drawer"]'),r=await scrim.boundingBox();
   if(phone&&touch)await page.touchscreen.tap(r.x+2,r.y+2);else await page.mouse.click(r.x+2,r.y+2);
   await drawer.waitFor({state:'hidden'});
   assert.equal(await page.locator('.kc-ice-grid input[data-qty-id="cube"]').inputValue(),'1','Backdrop close lost its bag');

   await review.click();await drawer.waitFor({state:'visible'});
   await closeDrawer(page,drawer,phone,touch);
   assert.equal(await page.locator('.kc-ice-grid input[data-qty-id="cube"]').inputValue(),'1','Closing review lost its bag');
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'order-drawer'}));

   await route(page,'/learn');
   const learn=page.locator('#learn-picker-trigger');
   if(await learn.isVisible()){
    await learn.click();await page.locator('#learn-picker-panel').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    if(await learn.getAttribute('aria-expanded')==='true')await page.locator('#main').click({position:{x:4,y:190}});
    assert.equal(await learn.getAttribute('aria-expanded'),'false');
    await learn.click();await page.locator('#learn-picker-panel').waitFor({state:'visible'});
    await page.locator('#main').click({position:{x:4,y:190}});
    assert.equal(await learn.getAttribute('aria-expanded'),'false');
    console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'learn-picker'}));
   }

   await route(page,'/restaurants');
   const type=page.locator('[data-guide-type-filter="mobile"]');
   if(await type.isVisible()){
    await type.click();await page.locator('#guide-filters').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    if(await type.getAttribute('aria-expanded')==='true')await page.locator('#main').click({position:{x:4,y:90}});
    assert.equal(await type.getAttribute('aria-expanded'),'false');
    await type.click();await page.locator('#guide-filters').waitFor({state:'visible'});
    await page.locator('#main').click({position:{x:4,y:90}});
    assert.equal(await type.getAttribute('aria-expanded'),'false');
    console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'guide-filter'}));
   }

   assert.equal(await page.locator('[data-screen-label="Account"]').count(),0);
   assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT&&window.KC_DATA.STAFF.length===0));
   results.push({width,engine:browser.browserType().name(),outsideDismissal:'passed',dirtyDrafts:'protected',orderDrawer:'retained',publicPopovers:'dismissed',sampleSignIn:'not required'});
  }catch(error){await snap(page,'dismissal-failure-'+width).catch(()=>{});throw error;}finally{await context.close();}
 }
 return results;
}

async function runCli(){
 const {chromium,webkit}=require('playwright');
 const output=path.resolve('evidence/interaction-consistency');
 fs.mkdirSync(output,{recursive:true});
 const base=process.env.PREVIEW_URL||'https://calebb.github.io/king-cube-preview/';
 const snap=async(page,name,selector)=>{const item=selector?page.locator(selector).filter({visible:true}).first():page;await item.screenshot({path:path.join(output,name+'.png')});};
 const browser=await chromium.launch({headless:true});
 let safari;
 try{
  const dismissal=await checkDismissal(browser,base,snap);
  safari=await webkit.launch({headless:true});
  const webkitDismissal=await checkDismissal(safari,base,snap,{widths:[390],touch:true});
  const report={url:base,dismissal,webkitDismissal};
  fs.writeFileSync(path.join(output,'dismissal-results.json'),JSON.stringify(report,null,2));
  console.log('DISMISSAL_PASS='+JSON.stringify(report));
 }finally{
  if(safari)await safari.close();
  await browser.close();
 }
}

module.exports={boot,openSignIn,route,checkDismissal};
if(require.main===module)runCli().catch(error=>{console.error(error);process.exitCode=1;});
