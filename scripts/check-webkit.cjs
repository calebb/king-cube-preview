'use strict';
const assert=require('node:assert/strict');
module.exports=async function(webkit,base,capture){
 const browser=await webkit.launch({headless:true}),reports=[];
 try{for(const width of [320,390]){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,colorScheme:'dark',reducedMotion:'reduce'}),page=await context.newPage();
 try{
 async function ready(route,label){await page.goto(base+'?webkit='+width+'#'+route);await page.locator('[data-screen-label="'+label+'"]').filter({visible:true}).first().waitFor();await page.waitForFunction(()=>!document.getElementById('kc-boot'));await page.evaluate(()=>document.fonts.ready);}
 async function audit(scope,name){const rows=await scope.locator('select').evaluateAll(es=>es.filter(e=>e.getBoundingClientRect().width>0).map(e=>({id:e.id||e.getAttribute('aria-label')||e.dataset.field||'',scheme:getComputedStyle(e).colorScheme,labels:[...e.options].map(o=>({label:o.label,value:o.value})),selected:e.selectedOptions[0]?.label})));
 for(const r of rows){assert(r.labels.length&&r.labels.every(o=>o.label.trim()),name+' has blank options');assert(r.selected&&r.selected.trim(),name+' has blank selection');assert(r.scheme.includes('light'),name+' has dark-native color mismatch');}reports.push({width,name,controls:rows});}
 await ready('/ice','Ice lineup');await audit(page,'catalog');const freq=page.locator('.kc-catalog-options select');
 for(const value of ['weekly','biweekly','monthly','once']){await freq.selectOption(value);assert.equal(await freq.inputValue(),value);}
 await capture(page,'webkit-catalog-'+width,'.kc-catalog-options');
 await page.locator('.kc-ice-card').first().locator('.kc-bag-step--plus').click();await page.getByRole('button',{name:/^(?:Review order|View \d+ bags?|\d+ bags?)(?:\s|$)/}).filter({visible:true}).first().click();
 const drawer=page.locator('[data-dlg="drawer"]');await audit(drawer,'stamp');await drawer.locator('#checkout-stamp-mode').selectOption('new');assert.equal(await drawer.locator('#checkout-stamp-mode').evaluate(e=>e.selectedOptions[0].label),'New stamp');assert.equal(await drawer.locator('.kc-cart-stamp-select').evaluate(e=>getComputedStyle(e,'::after').content),'none','Stamp must not layer an extra chevron');await capture(page,'webkit-stamp-'+width,'#checkout-stamp-mode');await drawer.getByRole('button',{name:'Close order',exact:true}).click();
 await ready('/learn','Learn');await audit(page,'learn');
 await ready('/ice','Ice lineup');await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();const auth=page.locator('[data-dlg="signin"]');await auth.getByRole('button',{name:'Try the sample account',exact:true}).click();await auth.getByRole('button',{name:'Show code',exact:true}).click();await auth.locator('[data-auth-focus="code"]').fill((await auth.locator('[data-signin-code]').innerText()).trim());await auth.getByRole('button',{name:'Sign in',exact:true}).click();await page.locator('[data-screen-label="Account"]').waitFor({state:'visible'});
 const picker=page.locator('[data-account-select="loc"]');await picker.locator('[data-account-select-trigger]').click();assert(await picker.getByRole('option').first().isVisible());await picker.getByRole('option').first().click();
 await page.evaluate(()=>location.hash='#/account/locations');await page.getByRole('button',{name:'Add a location',exact:true}).click();const location=page.locator('[data-dlg="location"]');await audit(location,'location');await capture(page,'webkit-location-'+width,'[data-dlg="location"]');await location.getByRole('button',{name:/Close/}).click();

 await page.evaluate(()=>scrollTo(0,0));const avatar=page.getByRole('button',{name:/account menu$/}).filter({visible:true}).first();await avatar.click();await page.getByRole('menuitem',{name:'My profile',exact:true}).click();
 const photo=page.locator('[data-dlg="profilePhoto"]');const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#233ED2';x.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1];});
 await photo.getByLabel('Profile photo',{exact:true}).setInputFiles({name:'profile.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await photo.getByAltText('Your selected profile photo',{exact:true}).waitFor();await capture(page,'webkit-profile-photo-'+width,'[data-dlg="profilePhoto"]');await photo.getByRole('button',{name:'Save',exact:true}).click();await photo.waitFor({state:'hidden'});await avatar.locator('img').waitFor();await avatar.click();await page.getByRole('menuitem',{name:'My profile',exact:true}).click();await photo.getByRole('button',{name:'Remove photo',exact:true}).click();await photo.getByRole('button',{name:'Save',exact:true}).click();await photo.waitFor({state:'hidden'});assert.equal(await avatar.locator('img').count(),0);
 await page.evaluate(()=>location.hash='#/account/popups');const popup=page.locator('kc-popup-workspace');await popup.locator('select').waitFor({state:'visible'});await audit(popup,'popups');await capture(page,'webkit-popups-'+width,'kc-popup-workspace');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }finally{await context.close();}
 }}finally{await browser.close();}return reports;
};