const assert=require('node:assert/strict');
async function boot(page,base,route='/ice'){
 const url=new URL(base);url.hash=route;await page.goto(url.href);
 await page.locator('[data-kc-root]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('kc-boot'));await page.evaluate(()=>document.fonts.ready);
}
async function route(page,path){await page.evaluate(p=>location.hash='#'+p,path);await page.waitForTimeout(180);}
async function sampleSignIn(page){
 const entry=page.getByRole('button',{name:'Sign in or open an account',exact:true});await entry.click();
 const auth=page.locator('[data-dlg="signin"]');await auth.waitFor({state:'visible'});
 await auth.getByRole('button',{name:'Try the sample account',exact:true}).click();
 await auth.getByRole('button',{name:'Show code',exact:true}).click();
 const field=auth.locator('[data-auth-focus="code"]');await field.waitFor({state:'visible'});
 await field.fill((await auth.locator('[data-signin-code]').innerText()).trim());
 await auth.getByRole('button',{name:'Sign in',exact:true}).click();await auth.waitFor({state:'hidden'});await route(page,'/account');
 await page.getByRole('heading',{name:'Sample Restaurant',exact:true}).waitFor({state:'visible'});
}
async function scrimPoint(dialog,page){
 const box=await dialog.boundingBox();assert(box,'Missing modal');
 const panel=await dialog.locator(':scope > .kc-customer-panel').boundingBox();
 if(panel&&panel.x<=box.x+1&&panel.y<=box.y+1&&panel.width>=box.width-2&&panel.height>=box.height-2)return null;
 return {x:box.x+2,y:box.y+2};
}
async function tapOutside(page,dialog,touch){
 const point=await scrimPoint(dialog,page);assert(point,'No exposed scrim');if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
}
async function checkDismissal(browser,base,snap,{widths=[320,390,768,1440],touch=true}={}){
 const results=[];
 for(const width of widths){
  const phone=width<600,context=await browser.newContext({viewport:{width,height:phone?568:900},hasTouch:phone&&touch,reducedMotion:'reduce'}),page=await context.newPage();
  try{
   await boot(page,base);const entry=page.getByRole('button',{name:'Sign in or open an account',exact:true}),auth=page.locator('[data-dlg="signin"]');
   await entry.focus();await entry.click();await auth.waitFor({state:'visible'});await snap(page,'signin-after-'+width);
   await auth.getByRole('heading').click();assert(await auth.isVisible(),'Inside click closed sign-in');
   const box=await auth.locator(':scope > .kc-customer-panel').boundingBox(),point=await scrimPoint(auth,page);
   await page.mouse.move(box.x+box.width/2,box.y+30);await page.mouse.down();await page.mouse.move(point.x,point.y);await page.mouse.up();assert(await auth.isVisible(),'Inside-to-outside drag closed sign-in');
   await tapOutside(page,auth,phone&&touch);await auth.waitFor({state:'hidden'});assert(await entry.evaluate(e=>e===document.activeElement),'Sign-in focus did not return');
   await entry.click();await auth.getByRole('textbox',{name:'Email',exact:true}).fill('typed@example.test');await tapOutside(page,auth,phone&&touch);
   const confirm=page.locator('[data-dlg="confirm"]');await confirm.waitFor({state:'visible'});await tapOutside(page,confirm,phone&&touch);await confirm.waitFor({state:'hidden'});
   assert.equal(await auth.getByRole('textbox',{name:'Email',exact:true}).inputValue(),'typed@example.test','Dismissed confirmation lost input');
   await tapOutside(page,auth,phone&&touch);await confirm.getByRole('button',{name:'Discard details',exact:true}).click();await auth.waitFor({state:'hidden'});
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'signin'}));await sampleSignIn(page);
   // An outside click on another actionable control still opens its destination.
   const picker=page.locator('[data-account-select="loc"]'),locationTrigger=picker.locator('[data-account-select-trigger]');
   assert.doesNotMatch(await locationTrigger.innerText(),/deliveries to/i);await locationTrigger.click();await picker.getByRole('option').waitFor({state:'visible'});
   const settingsTrigger=page.getByRole('button',{name:'Delivery settings',exact:true});await settingsTrigger.click();const settings=page.locator('[data-dlg="deliverySettings"]');await settings.waitFor({state:'visible'});
   assert.equal(await locationTrigger.getAttribute('aria-expanded'),'false');
   if(await scrimPoint(settings,page)){await tapOutside(page,settings,phone&&touch);await settings.waitFor({state:'hidden'});}else{await settings.getByRole('button',{name:'Close delivery settings',exact:true}).click();}
   await page.waitForFunction(()=>location.hash==='#/account');
   await locationTrigger.click();await page.getByRole('heading',{name:'Sample Restaurant',exact:true}).click();assert.equal(await locationTrigger.getAttribute('aria-expanded'),'false');
   if(width<780){const section=page.locator('[data-account-select="acctsection"]');await section.locator('[data-account-select-trigger]').click();await page.getByRole('heading',{name:'Sample Restaurant',exact:true}).click();assert.equal(await section.locator('[data-account-select-trigger]').getAttribute('aria-expanded'),'false');}
   const avatar=page.getByRole('button',{name:/account menu$/});await avatar.click();const menu=page.getByRole('menu',{name:'Account menu',exact:true});await menu.waitFor({state:'visible'});if(phone&&touch)await page.touchscreen.tap(2,2);else await page.mouse.click(2,2);await menu.waitFor({state:'hidden'});
   await avatar.click();await menu.getByRole('menuitem',{name:'My profile',exact:true}).click();const photo=page.locator('[data-dlg="profilePhoto"]');await photo.waitFor({state:'visible'});await tapOutside(page,photo,phone&&touch);await photo.waitFor({state:'hidden'});
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'settings-menus-profile'}));
   for(const kind of ['location','people']){
    await route(page,kind==='location'?'/account/locations':'/account/people');
    const add=page.getByRole('button',{name:kind==='location'?'Add a location':'Add a person',exact:true}),dialog=page.locator('[data-dlg="'+kind+'"]');
    await add.click();await dialog.waitFor({state:'visible'});await tapOutside(page,dialog,phone&&touch);await dialog.waitFor({state:'hidden'});
    await add.click();const field=kind==='location'?dialog.locator('[data-loc-field="label"]'):dialog.locator('[data-people-name]');await field.fill('Retained draft');await field.blur();await tapOutside(page,dialog,phone&&touch);await confirm.waitFor({state:'visible'});
    await tapOutside(page,confirm,phone&&touch);await confirm.waitFor({state:'hidden'});assert.equal(await field.inputValue(),'Retained draft');
    await tapOutside(page,dialog,phone&&touch);await confirm.getByRole('button',{name:kind==='location'?'Discard changes':'Discard details',exact:true}).click();await dialog.waitFor({state:'hidden'});
   }
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'dirty-location-people'}));
   await route(page,'/account');await page.locator('[data-add-delivery]').click();await page.getByRole('menuitem',{name:'Rush delivery',exact:true}).click();
   const rush=page.locator('[data-dlg="exceptionRequest"]');await rush.waitFor({state:'visible'});const date= rush.locator('kc-request-datetime');await date.locator('.trigger').click();
   const dateDialog=date.locator('dialog');await dateDialog.waitFor({state:'visible'});await page.mouse.click(2,2);await dateDialog.waitFor({state:'hidden'});assert(await rush.isVisible(),'Native calendar dismissal closed its parent');
   if(await scrimPoint(rush,page)){await tapOutside(page,rush,phone&&touch);await rush.waitFor({state:'hidden'});}else await rush.getByRole('button',{name:/Close/}).click();
   await route(page,'/ice');await page.getByRole('button',{name:'Add a bag of King Cube',exact:true}).click();
   const review=page.getByRole('button',{name:/^(Review order|View 1 bag|1 bag)(\s|$)/}).filter({visible:true}).first();await review.click();const drawer=page.locator('[data-dlg="drawer"]');await drawer.waitFor({state:'visible'});
   const scrim=page.locator('[data-overlay-backdrop="drawer"]'),r=await scrim.boundingBox();if(phone&&touch)await page.touchscreen.tap(r.x+2,r.y+2);else await page.mouse.click(r.x+2,r.y+2);await drawer.waitFor({state:'hidden'});assert.equal(await page.locator('.kc-ice-grid input[data-qty-id="cube"]').inputValue(),'1','Closing review lost its bag');
   console.log('DISMISSAL_STEP='+JSON.stringify({width,step:'native-calendar-drawer'}));
   await route(page,'/learn');const learn=page.locator('#learn-picker-trigger');if(await learn.isVisible()){await learn.click();await page.locator('#learn-picker-panel').waitFor({state:'visible'});await page.locator('#main').click({position:{x:4,y:190}});assert.equal(await learn.getAttribute('aria-expanded'),'false');}
   await route(page,'/restaurants');const type=page.locator('[data-guide-type-filter="mobile"]');if(await type.isVisible()){await type.click();await page.locator('#guide-filters').waitFor({state:'visible'});await page.locator('#main').click({position:{x:4,y:90}});assert.equal(await type.getAttribute('aria-expanded'),'false');}
   results.push({width,engine:browser.browserType().name(),outsideDismissal:'passed',dirtyDrafts:'protected',nativeCalendar:'parent retained',singleLocation:'retained',prefix:'absent'});
  }catch(error){await snap(page,'dismissal-failure-'+width).catch(()=>{});throw error;}finally{await context.close();}
 }
 return results;
}
module.exports={boot,sampleSignIn,route,checkDismissal};
