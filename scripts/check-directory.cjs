'use strict';
const assert=require('node:assert/strict');
module.exports=async function(browser,base,capture){
 const reports=[];
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await context.newPage();
  try{
   await page.goto(base+'?directory-review='+width+'#/restaurants');await page.locator('[data-screen-label="Restaurant guide"]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('kc-boot'));await page.evaluate(()=>document.fonts.ready);
   const tiles=page.locator('#guide-list .kc-venue-tile');await tiles.first().waitFor();assert.equal(await page.locator('.kc-venue-tile-logo').count(),0);
   const tile=tiles.first(),before=await tile.boundingBox();await tile.hover();await page.waitForTimeout(250);const after=await tile.boundingBox();
   assert.deepEqual(after,before,'Hover moves the venue card');const crisp=await tile.evaluate(e=>[e,...e.querySelectorAll('.kc-venue-tile-copy,.kc-venue-tile-name')].map(n=>({filter:getComputedStyle(n).filter,transform:getComputedStyle(n).transform})));assert(crisp.every(n=>n.filter==='none'&&n.transform==='none'),'Hover applies blur or transform');
   await capture(page,'directory-uniform-'+width,'#guide-list');
   await page.locator('#kc-search').fill('Kimball');const kimball=page.locator('#guide-list .kc-venue-tile-name').filter({hasText:'Kimball House'});await kimball.waitFor({state:'visible'});await kimball.click();
   assert.equal(await page.locator('#guide-list .kc-venue-tile-logo').count(),0);
   if(width===1440){const label=page.locator('.maplibregl-marker [data-label="1"]').filter({hasText:'Kimball House'});await label.waitFor({state:'visible',timeout:20000});assert.equal(await label.locator('[data-vname]').innerText(),'Kimball House');const style=await label.evaluate(e=>({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor,children:e.children.length}));assert.equal(style.children,1,'An outlined pointer returned');await capture(page,'map-label-'+width,'[data-directory-map-wrap]');reports.push({width,hover:'crisp',logos:0,label:style});}
   else reports.push({width,hover:'crisp',logos:0});
  }finally{await context.close();}
 }return reports;
};