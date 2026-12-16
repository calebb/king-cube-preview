const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const output=path.resolve('evidence/customer-browser'),widths=[320,390,768,900,901,1080,1440],results=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 fs.mkdirSync(output,{recursive:true});
 const base=process.env.PREVIEW_URL||'https://calebb.github.io/king-cube-preview/';
 const expected=fs.readFileSync('index.html','utf8'),hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
 let matched=false;
 for(let attempt=0;attempt<12;attempt++){
  const response=await fetch(base+'?release='+encodeURIComponent(process.env.GITHUB_SHA||Date.now())+'&attempt='+attempt,{cache:'no-store'});
  if(response.ok&&hash(await response.text())===hash(expected)){matched=true;break;}
  await sleep(2500);
 }
 assert(matched,'The live URL is not serving this exact published build.');
 console.log('LIVE_BUILD_MATCH='+hash(expected));
 const browser=await chromium.launch({headless:true});let current;
 async function ready(page,route,label){
  await page.goto(base+'?release='+encodeURIComponent(process.env.GITHUB_SHA||'qa')+'&qa='+encodeURIComponent(route)+'#'+route);
  await page.locator('[data-kc-root]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('kc-boot'));
  await page.locator('[data-screen-label="'+label+'"]').filter({visible:true}).first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
 }
 async function snap(page,name,selector,keepScroll=false){
  const locator=selector?page.locator(selector).filter({visible:true}).first():null;if(!selector&&!keepScroll)await page.evaluate(()=>scrollTo(0,0));
  if(locator)await locator.screenshot({path:path.join(output,name+'.png')});else await page.screenshot({path:path.join(output,name+'.png'),fullPage:!keepScroll});
  if([320,390,1440].some(w=>name.includes('-'+w))){const jpg=locator?await locator.screenshot({type:'jpeg',quality:75}):await page.screenshot({type:'jpeg',quality:75});console.log('KC_CHECKOUT_VISUAL_'+name+'='+jpg.toString('base64'));}
 }
 async function cart(page){
  const buttons=page.getByRole('button',{name:/^(?:Review order|View \d+ bags?|\d+ bags?)(?:\s|$)/}).filter({visible:true});assert(await buttons.count(),'Missing cart entry');
  await buttons.first().click();await page.locator('[data-dlg="drawer"]').waitFor({state:'visible'});
 }
 try{
 for(const width of widths){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',permissions:['geolocation'],geolocation:{latitude:33.749,longitude:-84.388}});
  const page=await ctx.newPage();current=page;const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE_ERROR',e.stack);});page.on('console',m=>{if(m.type()==='error')console.error('BROWSER_CONSOLE',m.text());});
  await ready(page,'/ice','Ice lineup');
  assert(await page.getByRole('button',{name:'Sign in or open an account',exact:true}).isVisible());
  assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT&&window.KC_DATA.STAFF.length===0));
  let card=page.locator('.kc-ice-card').first(),control=card.locator('[data-catalog-bags]');
  await control.locator('.kc-bag-step--plus').click();await page.waitForFunction(()=>document.querySelector('[data-catalog-bags] input').value==='1');
  const qty=control.locator('input');await qty.click();await page.waitForFunction(()=>{const e=document.querySelector('[data-catalog-bags] input');return e.selectionStart===0&&e.selectionEnd===e.value.length;});
  await page.keyboard.type('27');await qty.press('Tab');assert.equal(await qty.inputValue(),'27');await snap(page,'quantity-'+width,'.kc-ice-card');
  assert(await page.evaluate(()=>[...document.querySelectorAll('.kc-action-icon')].some(e=>e.getBoundingClientRect().width===20)));
  await cart(page);await page.locator('[data-dlg="drawer"]').getByRole('button',{name:'Continue',exact:true}).click();
  await page.waitForURL('**#/checkout');await page.locator('[data-checkout-page]').waitFor({state:'visible'});
  if(width<780){const details=page.locator('.kc-checkout-order-details');assert.equal(await details.evaluate(e=>e.open),false);await details.locator('summary').click();assert.equal(await details.evaluate(e=>e.open),true);await details.locator('summary').click();}
  assert.equal(await page.getByRole('button',{name:/^View \d+ bags?/}).filter({visible:true}).count(),0,'Checkout must not retain the catalog cart bar');
  await page.getByRole('button',{name:'Confirm test order',exact:true}).filter({visible:true}).click();
  await page.locator('[data-checkout-page] [aria-invalid="true"]').first().waitFor({state:'visible'});
  for(const[name,value]of Object.entries({biz:'Example Bar',contact:'Sample Owner',email:'owner@example.test',phone:'4045550100',street:'100 Example Street',city:'Atlanta',state:'GA',zip:'30303'}))await page.locator('[data-checkout-page] [name="'+name+'"]').fill(value);
  await page.getByText('Test checkout. No charge.',{exact:true}).filter({visible:true}).click();
  assert.equal(await page.locator('[data-checkout-page] [aria-invalid="true"]').count(),0,'Corrected checkout fields retained stale errors');await snap(page,'guest-checkout-'+width);
  await page.evaluate(()=>window.KC_CHECKOUT_PREVIEW.declineNext=true);
  await page.getByRole('button',{name:'Confirm test order',exact:true}).filter({visible:true}).click();
  await page.getByText('The test card was declined. Choose another method or try again. Your order is still here.',{exact:true}).filter({visible:true}).waitFor();
  assert(await page.locator('[data-checkout-page] [name="email"]').inputValue()==='owner@example.test');
  await page.getByRole('button',{name:'Confirm test order',exact:true}).filter({visible:true}).click();
  await page.getByRole('heading',{name:'Test order confirmed',exact:true}).filter({visible:true}).waitFor();await snap(page,'guest-confirmation-'+width);
  await ready(page,'/ice','Ice lineup');await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
  const auth=page.locator('[data-dlg="signin"]');await auth.waitFor({state:'visible'});
  const modal=await auth.locator(':scope > .kc-customer-panel').boundingBox();
  assert(modal.width<=480.5&&modal.height<850&&modal.x>=15&&modal.y>=15,'Sign-in expanded beyond its compact modal');
  const backdrop=await auth.boundingBox();
  assert(Math.abs(modal.x+modal.width/2-backdrop.x-backdrop.width/2)<1,'Sign-in is not centered in its backdrop');
  if([320,390,1440].includes(width))await snap(page,'signin-modal-'+width,'[data-dlg="signin"]');
  if(width===390){
   await auth.locator('[data-auth-focus="email"]').fill('unfinished@example.test');await auth.getByRole('button',{name:'Close',exact:true}).click();
   const discard=page.locator('[data-dlg="confirm"]');await discard.waitFor({state:'visible'});
   assert((await discard.locator(':scope > .kc-customer-panel').boundingBox()).width<=480.5);
   await discard.getByRole('button',{name:'Keep editing',exact:true}).click();
   assert.equal(await auth.locator('[data-auth-focus="email"]').inputValue(),'unfinished@example.test');
   await auth.getByRole('button',{name:'Close',exact:true}).click();
   await discard.getByRole('button',{name:'Discard details',exact:true}).click();await auth.waitFor({state:'hidden'});
   assert(await page.getByRole('button',{name:'Sign in or open an account',exact:true}).evaluate(e=>e===document.activeElement),'Sign-in focus did not return');
   await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
  }
  await auth.getByRole('button',{name:'Try the sample account',exact:true}).click();await auth.getByRole('button',{name:'Show code',exact:true}).click();
  const code=(await auth.locator('[data-signin-code]').innerText()).trim();await auth.locator('input[data-auth-focus="code"]').fill(code);
  await auth.getByRole('button',{name:/Sign in|Continue|Open account/}).filter({visible:true}).first().click();
  await page.locator('[data-screen-label="Account"]').filter({visible:true}).first().waitFor();
  assert.equal(await page.evaluate(()=>window.KC_DATA.ACCOUNT.name),'Sample Restaurant');assert.equal(await page.evaluate(()=>window.KC_DATA.STAFF.length),0);await snap(page,'account-'+width);
  await page.evaluate(()=>location.hash='#/ice');await page.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});card=page.locator('.kc-ice-card').first();if(await card.locator('input').inputValue()==='0')await card.locator('.kc-bag-step--plus').click();
  await cart(page);await page.locator('[data-dlg="drawer"]').getByRole('button',{name:'Continue',exact:true}).click();
  await page.locator('[data-checkout-details]').waitFor({state:'visible'});
  assert(await page.locator('.kc-checkout-saved').filter({visible:true}).count());
  await page.locator('[data-checkout-details] input[value="test_bank"]').check();await snap(page,'account-payment-'+width,'[data-dlg="drawer"]');
  await page.locator('[data-checkout-details]').getByRole('button',{name:'Confirm test order',exact:true}).click();await page.getByRole('heading',{name:'Bank payment processing',exact:true}).filter({visible:true}).waitFor();
  await page.locator('[data-dlg="drawer"] .kc-cart-close').click();
  if(width===390){
   await page.evaluate(()=>location.hash='#/ice');await page.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});
   await cart(page);let drawer=page.locator('[data-dlg="drawer"]');
   assert.equal(await drawer.getByRole('heading',{name:'Bank payment processing',exact:true}).filter({visible:true}).count(),0,'A prior payment receipt leaked into the new review');
   await drawer.locator('#checkout-stamp-mode').selectOption('new');
   assert.doesNotMatch(await drawer.locator('.kc-cart-footer').innerText(),/Includes the one-time|stamp/i);
   await drawer.getByRole('button',{name:'Continue',exact:true}).click();
   await drawer.locator('[data-cart-stamp-upload][aria-invalid="true"]').waitFor({state:'visible'});
   await drawer.getByText('Upload artwork to continue.',{exact:true}).waitFor();
   assert(await drawer.locator('[data-cart-stamp-upload]').evaluate(e=>e===document.activeElement),'Missing artwork was not focused');
   await snap(page,'stamp-missing-'+width,'[data-dlg="drawer"]');
   await drawer.getByRole('button',{name:'Add details',exact:true}).filter({visible:true}).click();
   await drawer.locator('[data-cart-stamp-note]').fill('Use the wordmark');
   await drawer.getByRole('button',{name:'Remove details',exact:true}).click();
   assert.equal(await drawer.locator('[data-cart-stamp-note]').inputValue(),'');assert.equal(await drawer.locator('[data-cart-stamp-note]').isVisible(),false);
   await drawer.locator('[data-cart-stamp-upload]').setInputFiles({name:'preview-wordmark.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M4 4h32v32H4z"/></svg>')});
   await drawer.getByText(/^Uploaded,/).waitFor();assert.equal(await drawer.locator('.kc-cart-stamp').getAttribute('data-stamp-invalid'),'false');
   await drawer.getByRole('button',{name:'Add details',exact:true}).filter({visible:true}).click();
   await drawer.locator('[data-cart-stamp-note]').fill('Centered on the cube');await snap(page,'stamp-details-'+width,'[data-dlg="drawer"]');
   await drawer.getByRole('button',{name:'Remove details',exact:true}).click();
   assert(await drawer.getByText(/^Uploaded,/).isVisible(),'Removing details removed the artwork');
   await drawer.getByRole('button',{name:'Continue',exact:true}).click();await drawer.locator('[data-checkout-details]').waitFor({state:'visible'});
   await drawer.locator('.kc-cart-close').click();
  }
  await ready(page,'/restaurants','Restaurant guide');
  const frame=page.locator('.kc-guide-controls'),b=await frame.boundingBox();assert(b.x>=0&&b.x+b.width<=width+1);
  assert.equal(await frame.locator('.kc-guide-count').count(),0);
  const nearBox=await frame.getByRole('button',{name:'Near me',exact:true}).boundingBox();assert(Math.abs(nearBox.width-(width<780?112:136))<1);
  if(width>=780)assert(await frame.locator('.kc-guide-toolbar').getByRole('checkbox',{name:'Award-winning',exact:true}).isVisible());
  await page.locator('#kc-search').fill('Kimball');await sleep(350);await page.getByRole('button',{name:'Clear search',exact:true}).click();await sleep(350);
  if(width>=780){await frame.getByRole('checkbox',{name:'Award-winning',exact:true}).filter({visible:true}).click();await frame.getByRole('checkbox',{name:'Award-winning',exact:true}).filter({visible:true}).click();}
  await frame.getByRole('button',{name:'Near me',exact:true}).click();await sleep(300);await snap(page,'guide-controls-'+width,'.kc-guide-controls');
  const type=[];
  for(const[route,label]of [['/learn','Learn'],['/about','About']]){
   await ready(page,route,label);const header=page.locator('.kc-editorial-intro');type.push(await header.evaluate(e=>{const h=getComputedStyle(e.querySelector('h1')),p=getComputedStyle(e.querySelector('p'));return {size:h.fontSize,line:h.lineHeight,weight:h.fontWeight,tracking:h.letterSpacing,body:p.fontSize,bodyLine:p.lineHeight,cols:getComputedStyle(e).gridTemplateColumns};}));await snap(page,label.toLowerCase()+'-intro-'+width,'.kc-editorial-intro');
  }
  assert.deepEqual(type[0],type[1],'Editorial intro roles or columns diverge');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
  results.push({width,status:'passed'});console.log('CHECKOUT PASS',width);await ctx.close();current=null;
 }
 const signupContext=await browser.newContext({viewport:{width:390,height:568},reducedMotion:'reduce'}),signup=await signupContext.newPage();current=signup;
 await ready(signup,'/ice','Ice lineup');
 await signup.locator('.kc-ice-card').first().locator('.kc-bag-step--plus').click();
 await cart(signup);await signup.locator('[data-dlg="drawer"]').getByRole('button',{name:'Continue',exact:true}).click();
 await signup.waitForURL('**#/checkout');
 await signup.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
 const fresh=signup.locator('[data-dlg="signin"]');
 await fresh.locator('[data-auth-focus="email"]').fill('new-owner@example.test');
 await fresh.getByRole('button',{name:'Show code',exact:true}).click();
 await fresh.locator('[data-auth-focus="code"]').fill((await fresh.locator('[data-signin-code]').innerText()).trim());
 await fresh.getByRole('button',{name:/Sign in|Continue|Open account/}).filter({visible:true}).first().click();
 await fresh.locator('[data-auth-focus="name"]').fill('New Owner');await fresh.locator('input[autocomplete="organization"]').fill('New Sample Restaurant');
 await fresh.getByRole('button',{name:'Create profile',exact:true}).click();
 await fresh.waitFor({state:'hidden'});assert(signup.url().includes('#/checkout'),'Signup discarded checkout route');
 assert.equal(await signup.locator('[data-checkout-page] [name="biz"]').inputValue(),'New Sample Restaurant');
 assert.equal(await signup.locator('[data-checkout-page] [name="email"]').inputValue(),'new-owner@example.test');
 assert(await signup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await signup.evaluate(()=>location.hash='#/account');await signup.locator('[data-screen-label="Account"]').waitFor({state:'visible'});
 await signup.getByRole('heading',{name:'New Sample Restaurant',exact:true}).waitFor();
 await signup.evaluate(()=>location.hash='#/ice');await signup.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});
 await signup.getByRole('button',{name:'New Owner, account menu',exact:true}).click();
 await signup.getByRole('menuitem',{name:/^New Owner/}).filter({visible:true}).click();
 await signup.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await signup.reload();
 await signup.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await signup.getByRole('heading',{name:'New Sample Restaurant',exact:true}).waitFor();
 assert.equal(await signup.evaluate(()=>window.KC_DATA.ACCOUNT.locations[0].street),'');
 for(const route of ['billing','locations','people','details','popups']){await signup.evaluate(r=>location.hash='#/account/'+r,route);await signup.locator('[data-screen-label="Account"]').waitFor({state:'visible'});}
 await signup.getByRole('button',{name:'New Owner, account menu',exact:true}).click();
 await signup.getByRole('menuitem',{name:'Sign out',exact:true}).click();
 assert.equal(await signup.evaluate(()=>sessionStorage.getItem('king-cube-public-profile-v1')),null);
 assert.equal(await signup.evaluate(()=>window.KC_DATA.ACCOUNT),null);
 results.push({width:390,height:568,route:'new-profile-checkout',status:'passed'});console.log('CHECKOUT SIGNUP PASS 390x568');
 await signupContext.close();current=null;
 for(const viewport of [{width:320,height:568},{width:1440,height:900}]){
  const context=await browser.newContext({viewport,reducedMotion:'reduce'}),profilePage=await context.newPage();current=profilePage;
  await ready(profilePage,'/ice','Ice lineup');await profilePage.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
  const auth=profilePage.locator('[data-dlg="signin"]'),panel=await auth.locator(':scope > .kc-customer-panel').boundingBox();
  assert(panel.y>=15&&panel.y+panel.height<=viewport.height-15,'Short sign-in escaped viewport');
  await auth.locator('[data-auth-focus="email"]').fill('owner-'+viewport.width+'@example.test');await auth.getByRole('button',{name:'Show code',exact:true}).click();
  await auth.locator('[data-auth-focus="code"]').fill((await auth.locator('[data-signin-code]').innerText()).trim());await auth.getByRole('button',{name:/Sign in|Continue|Open account/}).filter({visible:true}).first().click();
  await auth.locator('[data-auth-focus="name"]').fill('Preview Owner');await auth.locator('input[autocomplete="organization"]').fill('Own Restaurant');
  const create=auth.getByRole('button',{name:'Create profile',exact:true}),createBox=await create.boundingBox();assert(createBox.y>=0&&createBox.y+createBox.height<=viewport.height,'Create profile is unreachable');
  await create.click();await profilePage.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await profilePage.getByRole('heading',{name:'Own Restaurant',exact:true}).waitFor();
  assert.equal(await profilePage.locator('[data-screen-label="New account"]').isVisible(),false);
  await snap(profilePage,'new-profile-'+viewport.width);
  assert.equal(await profilePage.locator('.kc-delivery-card').count(),0,'Empty delivery hero returned');
  assert.equal(await profilePage.getByText('No deliveries yet.',{exact:true}).count(),1);
  assert.equal(await profilePage.getByText('Show all time',{exact:true}).filter({visible:true}).count(),0);
  assert.equal(await profilePage.getByRole('button',{name:'Delivery CSV',exact:true}).filter({visible:true}).count(),0);
  const picker=profilePage.locator('[data-account-select="loc"]');assert(await picker.isVisible());assert(await picker.locator('.acct-location-value').evaluate(e=>[e,...e.querySelectorAll('*')].filter(n=>n.textContent.trim()).every(n=>parseFloat(getComputedStyle(n).fontSize)>=15)),'Location name was reduced to label text');await picker.locator('[data-account-select-trigger]').click();
  const locationOption=picker.getByRole('option');assert.equal(await locationOption.count(),1);await locationOption.click();assert.equal(await picker.locator('[data-account-select-trigger]').getAttribute('aria-expanded'),'false');
  await profilePage.getByRole('button',{name:'Delivery settings',exact:true}).click();const settings=profilePage.locator('[data-dlg="deliverySettings"]');
  assert.doesNotMatch(await settings.innerText(),/Bag quantity|Change frequency|Skip this delivery|Pause deliveries|Weekly order reminder/);
  await settings.getByRole('button',{name:'Close delivery settings',exact:true}).click();
  await profilePage.evaluate(()=>location.hash='#/account/locations');
  await profilePage.getByRole('button',{name:'Add a location',exact:true}).click();
  const location=profilePage.locator('[data-dlg="location"]'),lp=await location.locator(':scope > .kc-customer-panel').boundingBox();
  assert(lp.width<=900.5&&lp.x>=11&&lp.y>=11&&lp.y+lp.height<=viewport.height-11,'Location modal escapes its viewport');
  await snap(profilePage,'location-modal-'+viewport.width,'[data-dlg="location"]');
  await location.getByRole('button',{name:/Close/}).click();
  await profilePage.evaluate(()=>location.hash='#/account/people');await profilePage.getByRole('button',{name:'Add a person',exact:true}).click();
  const people=profilePage.locator('[data-dlg="people"]'),pp=await people.locator(':scope > .kc-customer-panel').boundingBox();assert(pp.width<=760.5&&pp.x>=11&&pp.y>=11&&pp.y+pp.height<=viewport.height-11,'People modal escapes viewport');
  await snap(profilePage,'people-modal-'+viewport.width,'[data-dlg="people"]');
  await people.getByRole('button',{name:'Close add person',exact:true}).click();
  await profilePage.evaluate(()=>location.hash='#/account/details');
  await profilePage.getByLabel('Listing name',{exact:true}).fill('Live venue');
  await profilePage.getByLabel('Website',{exact:true}).fill('example.test');
  await profilePage.getByLabel(/^Instagram/).fill('kingcubeice');
  const preview=profilePage.locator('[data-guide-card-preview]');await preview.getByText('Live venue',{exact:true}).waitFor();
  assert.match(await preview.getByRole('link',{name:'@kingcubeice',exact:true}).getAttribute('href'),/^https:\/\/(?:www\.)?instagram\.com\/kingcubeice\/?$/);
  assert.equal(await preview.getByRole('link',{name:'Website',exact:true}).getAttribute('href'),'https://example.test/');
  await snap(profilePage,'listing-live-'+viewport.width,'[data-screen-label="Account"]');
  await profilePage.evaluate(()=>location.hash='#/account/popups');
  const popup=profilePage.locator('kc-popup-workspace');await popup.locator('[data-field="publicAddress"]').waitFor({state:'visible'});
  assert.equal(await popup.locator('textarea[data-field="publicAddress"]').count(),0);
  assert.equal(await popup.locator('[data-field="publicCity"]').count(),1);
  assert(await popup.locator('select').first().evaluate(e=>getComputedStyle(e).appearance==='none'&&getComputedStyle(e).backgroundImage.includes('data:image/svg')));
  await snap(profilePage,'popups-address-'+viewport.width,'kc-popup-workspace');



  await profilePage.evaluate(()=>scrollTo(0,0));await profilePage.getByRole('button',{name:'Preview Owner, account menu',exact:true}).click();
  await profilePage.getByRole('menuitem',{name:'My profile',exact:true}).click();
  const photo=profilePage.locator('[data-dlg="profilePhoto"]'),photoBox=await photo.locator(':scope > .kc-customer-panel').boundingBox();
  assert(photoBox.width<=480.5&&photoBox.x>=11&&photoBox.y>=11&&photoBox.y+photoBox.height<=viewport.height-11,'Photo modal escapes viewport');
  const png=await profilePage.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#233ED2';x.fillRect(0,0,128,128);x.fillStyle='#DCEBFB';x.fillRect(32,32,64,64);return c.toDataURL('image/png').split(',')[1];});
  await photo.getByLabel('Profile photo',{exact:true}).setInputFiles({name:'profile.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await photo.getByAltText('Your selected profile photo',{exact:true}).waitFor();await snap(profilePage,'profile-photo-'+viewport.width,'[data-dlg="profilePhoto"]');
  await photo.getByRole('button',{name:'Save',exact:true}).click();await photo.waitFor({state:'hidden'});
  const avatar=profilePage.getByRole('button',{name:'Preview Owner, account menu',exact:true});
  await avatar.locator('img').waitFor();await profilePage.reload();await profilePage.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await avatar.locator('img').waitFor();
  await avatar.click();await profilePage.getByRole('menuitem',{name:'My profile',exact:true}).click();await photo.getByRole('button',{name:'Remove photo',exact:true}).click();await photo.getByRole('button',{name:'Cancel',exact:true}).click();await photo.waitFor({state:'hidden'});assert.equal(await avatar.locator('img').count(),1,'Cancel removed committed photo');
  await avatar.click();await profilePage.getByRole('menuitem',{name:'My profile',exact:true}).click();await photo.getByRole('button',{name:'Remove photo',exact:true}).click();await photo.getByRole('button',{name:'Save',exact:true}).click();await photo.waitFor({state:'hidden'});assert.equal(await avatar.locator('img').count(),0,'Remove did not restore initials');
  await context.close();current=null;console.log('OWN PROFILE PASS',viewport.width,viewport.height);
 }

 for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:568},reducedMotion:'reduce'}),page=await context.newPage();current=page;
  await ready(page,'/ice','Ice lineup');await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
  const auth=page.locator('[data-dlg="signin"]');await auth.getByRole('button',{name:'Try the sample account',exact:true}).click();await auth.getByRole('button',{name:'Show code',exact:true}).click();
  await auth.locator('[data-auth-focus="code"]').fill((await auth.locator('[data-signin-code]').innerText()).trim());await auth.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await page.evaluate(()=>location.hash='#/ice');await page.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});
  await page.locator('.kc-ice-card').first().locator('.kc-bag-step--plus').click();
  await page.getByRole('button',{name:/^(?:Review order|View \d+ bags?|\d+ bags?)(?:\s|$)/}).filter({visible:true}).first().click();
  const drawer=page.locator('[data-dlg="drawer"]');await drawer.locator('#checkout-stamp-mode').selectOption('new');await drawer.locator('.kc-cart-body').evaluate(e=>e.scrollTop=0);
  await drawer.getByRole('button',{name:'Continue',exact:true}).click();await drawer.getByText('Upload artwork to continue.',{exact:true}).waitFor();
  const upload=await drawer.locator('.kc-cart-stamp-file-trigger').boundingBox(),body=await drawer.locator('.kc-cart-body').boundingBox();
  assert(upload.y>=body.y-1&&upload.y+upload.height<=body.y+body.height+1,'Upload target outside the short drawer body');
  await snap(page,'stamp-recovery-short-'+width);console.log('SHORT_STAMP_PASS',width);await context.close();current=null;
 }

 for(const width of [320,390,768,1079,1080,1440]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await context.newPage();current=page;
  await ready(page,'/ice','Ice lineup');
  const options=page.locator('.kc-catalog-options, aside[aria-label="Order summary"]').filter({visible:true}).first();
  assert.equal(await page.locator('.kc-catalog-options').isVisible(),width<1080,'Pricing controls do not follow the hidden summary boundary');
  assert.equal(await options.getByRole('group',{name:'Delivery or pickup',exact:true}).count(),1);
  await page.locator('.kc-ice-card').nth(0).locator('.kc-bag-step--plus').click();await page.locator('.kc-ice-card').nth(1).locator('.kc-bag-step--plus').click();
  const expected=await page.evaluate(()=>{const p=window.KC_DATA.PRODUCTS.find(p=>p.id==='cube');return Object.fromEntries(window.KC_DATA.FREQUENCIES.map(f=>[f.id,window.KC.money.fmt(window.KC.catalog.listBagPrice(p,f.id))]));});
  await options.getByRole('button',{name:/^Pickup/}).click();
  for(const [id,label] of [['weekly','Weekly'],['biweekly','Every 2 weeks'],['monthly','Monthly'],['once','One time']]){
   if(width<1080)await options.getByRole('combobox',{name:'Frequency',exact:true}).selectOption(id);
   else await options.getByRole('group',{name:'Frequency',exact:true}).getByRole('button',{name:new RegExp('^'+label)}).click();
   assert.equal(await page.locator('.kc-ice-card-price strong').first().innerText(),expected.weekly);
  }
  await page.evaluate(()=>location.hash='#/ice/cube');await page.locator('[data-screen-label="Product detail"]').waitFor({state:'visible'});
  const panel=page.locator('.kc-pdp-order-panel'),methods=panel.getByRole('group',{name:'Delivery or pickup',exact:true}),frequency=panel.getByRole('group',{name:'Frequency',exact:true});
  assert((await methods.boundingBox()).y<(await frequency.boundingBox()).y,'Fulfillment must precede price choices');
  assert((await panel.innerText()).includes('Pickup price per bag'));assert.equal(await panel.locator('.kc-pricing-context').count(),0);
  assert.deepEqual(await frequency.locator('button > span:last-child').allInnerTexts(),Object.keys(expected).map(()=>expected.weekly));
  await methods.getByRole('button',{name:/^Delivery/}).click();
  assert((await panel.innerText()).includes('Delivery price per bag'));
  assert.deepEqual(await frequency.locator('button > span:last-child').allInnerTexts(),Object.values(expected));
  await frequency.getByRole('button',{name:/^Monthly, delivery,/}).click();
  if([390,1440].includes(width))await snap(page,'fulfillment-product-'+width,'.kc-pdp-order-panel');
  const review=panel.getByRole('button',{name:'Review order',exact:true}).filter({visible:true});await review.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  const reviewBox=await review.boundingBox();assert(reviewBox.y>=90&&reviewBox.y+reviewBox.height<=820,'PDP review action is not clear of the fixed bars');
  if([390,1440].includes(width))await snap(page,'fulfillment-product-action-'+width,null,true);
  await review.click();const drawer=page.locator('[data-dlg="drawer"]');await drawer.getByRole('button',{name:/^Pickup/}).click();await drawer.getByRole('button',{name:'Close order',exact:true}).click();
  assert.equal(await methods.getByRole('button',{name:/^Pickup/}).getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>location.hash='#/ice');await page.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});await page.reload();await page.locator('[data-screen-label="Ice lineup"]').waitFor({state:'visible'});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('kc-order-v1')));assert.equal(saved.fulfill,'pickup');assert.equal(saved.freq,'monthly');assert.equal(saved.cart.cube,1);assert.equal(saved.cart['high-cube'],1);
  if(width<1080)assert.equal(await page.locator('.kc-catalog-options select').inputValue(),'monthly');
  if([390,1440].includes(width))await snap(page,'fulfillment-catalog-'+width,width<1080?'.kc-catalog-options':'aside[aria-label="Order summary"]');
  await ready(page,'/','Home');
  const homeOptions=page.locator('.kc-catalog-options, aside[aria-label="Order summary"]').filter({visible:true}).first();await homeOptions.getByRole('button',{name:/^Delivery/}).click();
  assert.equal(await page.locator('.kc-ice-card-price strong').first().innerText(),expected.monthly);
  if([390,1440].includes(width)){
   await page.evaluate(()=>scrollTo(0,0));
   await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();const auth=page.locator('[data-dlg="signin"]');
   await auth.getByRole('button',{name:'Try the sample account',exact:true}).click();await auth.getByRole('button',{name:'Show code',exact:true}).click();await auth.locator('[data-auth-focus="code"]').fill((await auth.locator('[data-signin-code]').innerText()).trim());await auth.getByRole('button',{name:'Sign in',exact:true}).click();
   await page.locator('[data-screen-label="Account"]').waitFor({state:'visible'});await page.evaluate(()=>location.hash='#/ice/cube');await page.locator('[data-screen-label="Product detail"]').waitFor({state:'visible'});
   await page.locator('.kc-pdp-order-panel').getByRole('button',{name:/^Pickup/}).click();assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('kc-order-v1')))).freq,'monthly');
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Pricing controls overflow');
  console.log('FULFILLMENT_PASS',width);await context.close();current=null;
 }
 const ctx=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'no-preference',recordVideo:{dir:path.join(output,'motion'),size:{width:390,height:900}}}),page=await ctx.newPage();current=page;await ready(page,'/ice','Ice lineup');
 const card=page.locator('.kc-ice-card').first(),plus=card.locator('.kc-bag-step--plus'),minus=card.locator('.kc-bag-step--minus'),pill=card.locator('.kc-bag-control'),before=await pill.boundingBox();
 await plus.click();await page.waitForFunction(()=>document.querySelector('.kc-bag-step--plus').getAnimations().some(a=>a.id==='kc-bag-button'));
 await sleep(45);await snap(page,'button-feedback-390','.kc-ice-card');
 assert.equal(await card.locator('[data-motion-echo]').count(),0,'Product sheen/echo returned');
 assert.equal(await card.locator('.kc-ice-card-art').evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.id.startsWith('kc-')).length),0,'The product still animates');
 for(let i=0;i<5;i++)await plus.click({delay:20});for(let i=0;i<3;i++)await minus.click({delay:20});
 const after=await pill.boundingBox();assert.deepEqual(after,before,'Quantity shell moved');
 await sleep(350);assert.equal(await pill.locator('[data-kc-bag-feedback]').count(),0);
 await page.emulateMedia({reducedMotion:'reduce'});await plus.click();assert.equal(await pill.locator('[data-kc-bag-feedback]').count(),0,'Reduced motion did not bypass feedback');
 console.log('BUTTON FEEDBACK PASS');
 const heroReport=await require('./check-hero-motion.cjs')(browser,base);console.log('HERO_MOTION_PASS='+JSON.stringify(heroReport));
 const studyReport=await require('./check-hero-study.cjs')(browser,base,snap);console.log('HERO_STUDY_PASS='+JSON.stringify(studyReport));
 const directoryReport=await require('./check-directory.cjs')(browser,base,snap);console.log('DIRECTORY_POLISH_PASS='+JSON.stringify(directoryReport));
 const webkitReport=await require('./check-webkit.cjs')(webkit,base,snap);console.log('WEBKIT_CONTROLS_PASS='+JSON.stringify(webkitReport));
 await ctx.close();current=null;
 }catch(error){
  if(current){console.log('CHECKOUT_DIAGNOSTIC='+JSON.stringify(await current.evaluate(()=>({url:location.href,text:document.body.innerText.slice(0,4500),root:document.querySelector('[data-kc-root]')?.textContent.slice(0,2000)}))));await snap(current,'failure-390').catch(()=>{});}throw error;
 }finally{
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({commit:process.env.GITHUB_SHA,url:base,widths,results},null,2));await browser.close();
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});