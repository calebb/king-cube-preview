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
 const drawer=page.locator('[data-dlg="drawer"]');await audit(drawer,'stamp');await drawer.locator('#checkout-stamp-mode').getByRole('radio',{name:'New stamp',exact:true}).click();assert.equal(await drawer.locator('#checkout-stamp-mode').getByRole('radio',{name:'New stamp',exact:true}).getAttribute('aria-checked'),'true');await capture(page,'webkit-stamp-'+width,'#checkout-stamp-mode');await drawer.getByRole('button',{name:'Close order',exact:true}).click();
 await ready('/learn','Learn');await audit(page,'learn');
 await ready('/ice','Ice lineup');
 await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
 const auth=page.locator('[data-dlg="signin"]');await auth.waitFor({state:'visible'});
 assert(await auth.getByRole('textbox',{name:'Email',exact:true}).isVisible());
 await page.keyboard.press('Escape');await auth.waitFor({state:'hidden'});
 assert.equal(await page.locator('[data-screen-label="Account"]').count(),0);
 assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT&&window.KC_DATA.STAFF.length===0));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }finally{await context.close();}
 }}finally{await browser.close();}return reports;
};
