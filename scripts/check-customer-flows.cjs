const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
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
  await page.goto(base+'?release='+encodeURIComponent(process.env.GITHUB_SHA||'live')+'&qa='+encodeURIComponent(route)+'#'+route);
  await page.locator('[data-kc-root]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('kc-boot'));
  await page.locator('[data-screen-label="'+label+'"]').filter({visible:true}).first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
 }
 async function snap(page,name,selector){
  const locator=selector?page.locator(selector).filter({visible:true}).first():null;if(!selector)await page.evaluate(()=>scrollTo(0,0));
  if(locator)await locator.screenshot({path:path.join(output,name+'.png')});else await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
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
  await page.getByText('Payment preview. No real payment will be collected.',{exact:true}).filter({visible:true}).click();
  assert.equal(await page.locator('[data-checkout-page] [aria-invalid="true"]').count(),0,'Corrected checkout fields retained stale errors');await snap(page,'guest-checkout-'+width);
  await page.evaluate(()=>window.KC_CHECKOUT_PREVIEW.declineNext=true);
  await page.getByRole('button',{name:'Confirm test order',exact:true}).filter({visible:true}).click();
  await page.getByText('The test card was declined. Choose another method or try again. Your order is still here.',{exact:true}).filter({visible:true}).waitFor();
  assert(await page.locator('[data-checkout-page] [name="email"]').inputValue()==='owner@example.test');
  await page.getByRole('button',{name:'Confirm test order',exact:true}).filter({visible:true}).click();
  await page.getByRole('heading',{name:'Test order confirmed',exact:true}).filter({visible:true}).waitFor();await snap(page,'guest-confirmation-'+width);
  await ready(page,'/ice','Ice lineup');await page.getByRole('button',{name:'Sign in or open an account',exact:true}).click();
  const auth=page.locator('[data-dlg="signin"]');await auth.waitFor({state:'visible'});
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
  await ready(page,'/restaurants','Restaurant guide');
  const frame=page.locator('.kc-guide-controls'),b=await frame.boundingBox();assert(b.x>=0&&b.x+b.width<=width+1);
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
 results.push({width:390,height:568,route:'new-profile-checkout',status:'passed'});console.log('CHECKOUT SIGNUP PASS 390x568');
 await signupContext.close();current=null;
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),marketing=await context.newPage();current=marketing;
  for(const [route,label,name] of [['/','Home','home'],['/club','The Club','club'],['/restaurants','Restaurant guide','guide']]){
   await ready(marketing,route,label);
   assert(await marketing.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Live marketing overflow '+route+' '+width);
   await snap(marketing,'live-marketing-'+name+'-'+width);
   results.push({width,route,status:'passed',kind:'live-marketing'});console.log('LIVE MARKETING PASS',route,width);
  }
  await context.close();current=null;
 }
 const ctx=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'no-preference',recordVideo:{dir:path.join(output,'motion'),size:{width:390,height:900}}}),page=await ctx.newPage();current=page;await ready(page,'/ice','Ice lineup');
 for(const variant of ['count','settle','facet']){
  await page.evaluate(v=>window.KC_CHECKOUT_PREVIEW.motionVariant=v,variant);const card=page.locator('.kc-ice-card').first(),plus=card.locator('.kc-bag-step--plus'),minus=card.locator('.kc-bag-step--minus'),box=await plus.locator('svg').boundingBox();
  await plus.click();await sleep(80);await snap(page,'motion-'+variant+'-390','.kc-ice-card');for(let i=0;i<4;i++)await plus.click({delay:25});for(let i=0;i<3;i++)await minus.click({delay:25});
  const after=await plus.locator('svg').boundingBox();assert(Math.abs(box.x-after.x)<1&&Math.abs(box.y-after.y)<1,'The plus glyph moved within its fixed shell');await sleep(450);
 }
 await ctx.close();current=null;
 }catch(error){
  if(current){console.log('CHECKOUT_DIAGNOSTIC='+JSON.stringify(await current.evaluate(()=>({url:location.href,text:document.body.innerText.slice(0,4500),root:document.querySelector('[data-kc-root]')?.textContent.slice(0,2000)}))));await snap(current,'failure-390').catch(()=>{});}throw error;
 }finally{
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({commit:process.env.GITHUB_SHA,url:base,widths,results},null,2));await browser.close();
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});