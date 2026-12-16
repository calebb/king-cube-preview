'use strict';
const assert = require('node:assert/strict');

// Runs only against the caller's isolated guest page. No order/payment is submitted.
module.exports = async function checkPrices(page, snap, options = {}) {
  const baseline = options.baseline === true;
  const width = page.viewportSize().width;
  const summary = page.locator('aside[aria-label="Order summary"]');
  const desktop = await summary.isVisible();
  const originalMotion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const cube = page.locator('.kc-ice-card').filter({has:page.getByRole('heading',{name:'King Cube',exact:true})}).first();
  const input = cube.locator('input[data-qty-id="cube"]');
  const frequencyLabels = {weekly:'Weekly',biweekly:'Every 2 weeks',monthly:'Monthly',once:'One time'};
  const results = {width, baseline, desktop, traces:[], genuineCents:null};

  async function setQuantity(value) {
    if (!(await input.isVisible())) await cube.getByRole('button',{name:'Add a bag of King Cube',exact:true}).click();
    await input.fill(String(value));
    await input.press('Enter');
  }
  async function cadence(id) {
    if(desktop) await summary.getByRole('group',{name:'Frequency',exact:true}).getByRole('button',{name:new RegExp('^'+frequencyLabels[id])}).click();
    else await page.getByRole('combobox',{name:'Frequency',exact:true}).filter({visible:true}).selectOption(id);
  }
  async function fulfillment(id) {
    const owner = desktop ? summary : page.locator('.kc-catalog-options').filter({visible:true});
    await owner.getByRole('group',{name:'Delivery or pickup',exact:true}).getByRole('button',{name:new RegExp('^'+(id==='pickup'?'Pickup':'Delivery'))}).click();
  }
  async function quote(bags,frequency,method) {
    return page.evaluate(({bags,frequency,method})=>{
      const q=window.KC.pricing.quote({cube:bags},frequency,{fulfillment:method});
      if(!q.ok)throw Error('Price fixture quote failed: '+JSON.stringify(q.errors));
      return {cents:q.totalCents,text:window.KC.money.fmt(q.totalCents)};
    },{bags,frequency,method});
  }
  async function currentText() {
    return page.evaluate(desktop=>{
      const visible=n=>n&&n.getClientRects().length;
      if(desktop)return [...document.querySelectorAll('aside[aria-label="Order summary"] .kc-catalog-estimate strong')].find(visible)?.textContent.trim()||'';
      const button=[...document.querySelectorAll('button')].find(n=>visible(n)&&/^View\s+\d+\s+bags?\s*\$/.test(n.textContent.trim().replace(/\s+/g,' ')));
      return button?.lastElementChild?.textContent.trim()||'';
    },desktop);
  }
  async function exact(expected) {
    for(let tries=0;tries<25;tries++){
      if(await currentText()===expected)return;
      await page.waitForTimeout(20);
    }
    assert.equal(await currentText(),expected,'Visible estimate must equal the current exact quote');
  }
  async function startTrace() {
    await page.evaluate(desktop=>{
      const visible=n=>n&&n.getClientRects().length;
      const trace={samples:[],raf:0,observer:null};
      const read=()=>{
        const owner=[...document.querySelectorAll('aside[aria-label="Order summary"]')].find(visible);
        let amount=owner?.querySelector('.kc-catalog-estimate strong');
        if(!desktop){const b=[...document.querySelectorAll('button')].find(n=>visible(n)&&/^View\s+\d+\s+bags?\s*\$/.test(n.textContent.trim().replace(/\s+/g,' ')));amount=b?.lastElementChild;}
        if(!amount||!visible(amount))return;
        const r=amount.getBoundingClientRect(),row=amount.parentElement.getBoundingClientRect();
        const cta=owner&&[...owner.querySelectorAll('button')].find(n=>/^Review order/.test(n.textContent.trim()));
        const style=getComputedStyle(amount);
        trace.samples.push({text:amount.textContent.trim(),x:r.x,y:r.y,width:r.width,height:r.height,
          rowLeft:row.left,rowRight:row.right,whiteSpace:style.whiteSpace,
          ctaY:cta?.getBoundingClientRect().y??null});
      };
      trace.observer=new MutationObserver(read);trace.observer.observe(document.body,{subtree:true,childList:true,characterData:true});
      const frame=()=>{read();trace.raf=requestAnimationFrame(frame);};frame();
      window.__kcPriceTrace=trace;
    },desktop);
  }
  async function stopTrace() {
    return page.evaluate(()=>{
      const t=window.__kcPriceTrace;if(!t)return [];
      cancelAnimationFrame(t.raf);t.observer.disconnect();delete window.__kcPriceTrace;return t.samples;
    });
  }
  async function traceChanges(reducedMotion) {
    await page.emulateMedia({reducedMotion:reducedMotion?'reduce':'no-preference'});
    await fulfillment('delivery');await cadence('once');await page.waitForTimeout(450);
    const allowed=[];
    for(const method of ['delivery','pickup'])for(const f of Object.keys(frequencyLabels))allowed.push((await quote(108,f,method)).text);
    await startTrace();
    try {
      for(const id of ['monthly','weekly','once','monthly']){
        await cadence(id);
        if(!baseline)await exact((await quote(108,id,'delivery')).text);
        await page.waitForTimeout(35);
      }
      await fulfillment('pickup');
      if(!baseline)await exact((await quote(108,'monthly','pickup')).text);
      await page.waitForTimeout(35);
      await fulfillment('delivery');
      if(!baseline)await exact((await quote(108,'monthly','delivery')).text);
      await page.waitForTimeout(450);
    } finally {
      const samples=await stopTrace(),distinct=[...new Set(samples.map(s=>s.text))];
      if(!baseline) {
        assert(samples.length>5,'Price trace must observe the rendered interaction');
        for(const text of distinct)assert(allowed.includes(text),'Artificial intermediate estimate: '+text);
        if(desktop){
          for(const s of samples){
            assert.equal(s.whiteSpace,'nowrap','Estimate is a single atomic amount');
            assert(s.x>=s.rowLeft-1&&s.x+s.width<=s.rowRight+1,'Estimate escapes its row');
          }
          const positions=samples.map(s=>s.ctaY).filter(Number.isFinite);
          assert(Math.max(...positions)-Math.min(...positions)<=1.1,'Review CTA jumps during equal-digit whole-dollar changes');
        }
      }
      results.traces.push({reducedMotion,allowed:[...new Set(allowed)],distinct,samples});
    }
  }

  let savedPrices;
  try {
    await setQuantity(108);
    await traceChanges(false);
    await traceChanges(true);
    if(desktop&&snap)await snap(page,'price-'+(baseline?'before':'after')+'-'+width,'aside[aria-label="Order summary"]');
    // Local mutable fixture only: verify genuine cents are preserved, then restore.
    savedPrices=await page.evaluate(()=>{
      const p=window.KC_DATA.PRODUCTS.find(p=>p.id==='cube');
      const saved=JSON.parse(JSON.stringify(p.priceByFrequency));
      p.priceByFrequency={...p.priceByFrequency,weekly:2625,biweekly:3125,monthly:3625,once:5025};
      return saved;
    });
    await setQuantity(1);await fulfillment('pickup');await cadence('once');await cadence('monthly');
    const expected=await quote(1,'monthly','pickup');
    assert(expected.cents%100!==0,'Genuine-cent fixture must contain fractional dollars');
    if(!baseline)await exact(expected.text);
    else await page.waitForTimeout(450);
    results.genuineCents={expected:expected.text,observed:await currentText()};
    if(!baseline&&desktop){
      const metrics=await summary.locator('.kc-catalog-estimate strong').evaluate(n=>{
        const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect();
        return {whiteSpace:getComputedStyle(n).whiteSpace,left:r.left,right:r.right,parentLeft:p.left,parentRight:p.right};
      });
      assert.equal(metrics.whiteSpace,'nowrap');
      assert(metrics.left>=metrics.parentLeft-1&&metrics.right<=metrics.parentRight+1,'Genuine cents escape the estimate row');
    }
  } finally {
    await stopTrace();
    if(savedPrices)await page.evaluate(saved=>{window.KC_DATA.PRODUCTS.find(p=>p.id==='cube').priceByFrequency=saved;},savedPrices);
    await page.emulateMedia({reducedMotion:originalMotion?'reduce':'no-preference'});
    // Requote with the restored catalog and leave a predictable isolated cart.
    await setQuantity(108);await fulfillment('delivery');await cadence('monthly');await page.waitForTimeout(450);
  }
  console.log('PRICE_CONSISTENCY='+JSON.stringify({...results,traces:results.traces.map(({samples,...trace})=>({...trace,sampleCount:samples.length}))}));
  return results;
};
