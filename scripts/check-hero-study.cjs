'use strict';
const assert=require('node:assert/strict');
module.exports=async function(browser,base,capture){
 const reports=[];
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await context.newPage();
  try{
   await page.goto(new URL('hero-study/',base).href);await page.waitForFunction(()=>typeof window.heroStudyDiagnostics==='function');await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.locator('#choices .choice').count(),6);
   for(let i=1;i<=6;i++){
    await page.getByRole('button',{name:new RegExp('^View option '+i+':')}).click();
    await page.waitForFunction(n=>window.heroStudyDiagnostics().option===n,i);
    const d=await page.evaluate(()=>window.heroStudyDiagnostics());
    assert(d.scrollWidth<=width+1,'Study horizontal overflow '+width+'/'+i);assert(d.fonts.every(f=>f.loaded),'Study fonts missing');
    await page.locator('#full img').evaluate(e=>e.decode());assert((await page.evaluate(()=>window.heroStudyDiagnostics())).photo.every(p=>p.naturalWidth>0));
    if(width<600){const intro=await page.locator('#full .intro').boundingBox(),photo=await page.locator('#full .photo').boundingBox(),hero=await page.locator('#full .hero').boundingBox();assert(intro.y+intro.height<=photo.y+1,'Mobile actions must precede the photo');assert(photo.width>=hero.width*.95,'Mobile photo is needlessly compact');}
    if(width>=1000&&i===5){const script=await page.locator('#full .editorial .c').boundingBox(),intro=await page.locator('#full .intro').boundingBox();assert(script.y+script.height<=intro.y,'The bar edition script overlaps supporting copy');}
    assert.equal(d.activeOptions,1);assert.equal(d.activeAnimations,0);
    if(width===390||width===1440)await capture(page,'hero-option-'+i+'-'+width,'#full .hero');
    reports.push({width,option:i,status:'passed'});
   }
   if(width===1440)await capture(page,'hero-six-overview-1440','#choices');
   await page.locator('#choices .choice').first().focus();await page.keyboard.press('End');assert.equal(await page.evaluate(()=>window.heroStudyDiagnostics().option),6);
   await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>window.heroStudyDiagnostics().option),1);
  }finally{await context.close();}
 }
 const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference'}),page=await context.newPage();
 try{
  await page.goto(new URL('hero-study/',base).href);await page.waitForFunction(()=>typeof window.heroStudyDiagnostics==='function');await page.evaluate(()=>document.fonts.ready);
  await page.getByRole('button',{name:'Replay entrance',exact:true}).click();await page.waitForFunction(()=>window.heroStudyDiagnostics().activeAnimations>0);
  await page.getByRole('button',{name:'Motion on',exact:true}).click();assert.equal(await page.evaluate(()=>window.heroStudyDiagnostics().activeAnimations),0);
  await page.getByRole('button',{name:'Motion off',exact:true}).click();await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>window.heroStudyDiagnostics().reducedMotion&&window.heroStudyDiagnostics().activeAnimations===0);assert.equal(await page.evaluate(()=>window.heroStudyDiagnostics().activeAnimations),0);
 }finally{await context.close();}
 return reports;
};
