'use strict';
const assert=require('node:assert/strict');

/** Read-only stroke regression on the normal browser UI.
 * Caller supplies a booted marketing page and snap(page,name,selector?).
 * The sanitized public preview has no signed-in account surface.
 * No controller access, fixtures or provider writes.
 */
module.exports=async function checkStrokes(page,snap,options={}){
  const baseline=!!options.baseline,tag=baseline?'before':'after',original=page.viewportSize();
  const results={baseline,account:[],families:[]};
  async function route(hash,label){
    await page.evaluate(h=>{location.hash=h;window.scrollTo(0,0);},hash);
    await page.locator('[data-screen-label="'+label+'"]').filter({visible:true}).waitFor({state:'visible'});
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.scrollTo(0,0);});
  }
  async function edge(selector,side){
    return page.locator(selector).filter({visible:true}).first().evaluate((el,side)=>{
      const s=getComputedStyle(el),r=el.getBoundingClientRect(),prop='border'+side;
      return {width:parseFloat(s[prop+'Width']),color:s[prop+'Color'],style:s[prop+'Style'],
        top:r.top+scrollY,bottom:r.bottom+scrollY,left:r.left+scrollX,right:r.right+scrollX,
        fractionalY:(r.top+scrollY)%1,fractionalBottom:(r.bottom+scrollY)%1,dpr:devicePixelRatio};
    },side);
  }
  async function control(selector){
    const loc=page.locator(selector).filter({visible:true}).first();
    if(!await loc.count())return null;
    return loc.evaluate(el=>{
      const s=getComputedStyle(el),r=el.getBoundingClientRect();
      return {tag:el.tagName.toLowerCase(),widths:['Top','Right','Bottom','Left'].map(x=>parseFloat(s['border'+x+'Width'])),
        colors:['Top','Right','Bottom','Left'].map(x=>s['border'+x+'Color']),outlineWidth:s.outlineWidth,
        outlineStyle:s.outlineStyle,selected:el.getAttribute('aria-checked')||el.getAttribute('aria-pressed')||el.getAttribute('data-selected'),
        box:{x:r.x,y:r.y,width:r.width,height:r.height},fractionalY:r.y%1,dpr:devicePixelRatio};
    });
  }
  function onePixel(record,context){
    if(!baseline){assert(record,context+' is missing');assert(record.widths.some(x=>x>0),context+' has no measured border');
      for(const w of record.widths.filter(x=>x>0))assert.equal(w,1,context+' changed ordinary border width');}
  }
  try{
    assert.equal(await page.locator('[data-screen-label="Account"]').count(),0,'Marketing preview exposed Account during stroke checks');
    assert(await page.evaluate(()=>!window.KC_DATA.ACCOUNT),'Marketing preview installed account data during stroke checks');
    await page.setViewportSize({width:1440,height:900});
    const families=[
      {hash:'#/',label:'Home',selectors:['.kc-ice-card','[data-catalog-bags]']},
      {hash:'#/ice',label:'Ice lineup',selectors:['.kc-ice-card','[data-catalog-bags]']},
      {hash:'#/ice/cube',label:'Product detail',selectors:['button[role="radio"]','button[aria-pressed]']},
      {hash:'#/club',label:'The Club',selectors:['.kc-club-perks li']},
      {hash:'#/learn',label:'Learn',selectors:['select','input']},
      {hash:'#/restaurants',label:'Restaurant guide',selectors:['.kc-venue-tile','.kc-guide-search-field']}
    ];
    for(const f of families){
      await route(f.hash,f.label);
      const screen='[data-screen-label="'+f.label+'"]',samples=[];
      for(const selector of f.selectors){
        const value=await control(screen+' '+selector);
        if(value&&value.widths.some(x=>x>0)){onePixel(value,f.label+' '+selector);samples.push({selector,...value});}
      }
      // Collect selected/unselected controls together without changing an order.
      const states=await page.locator(screen).filter({visible:true}).evaluate(root=>
        [...root.querySelectorAll('button[role="radio"],button[aria-pressed]')]
          .filter(el=>el.getClientRects().length)
          .map(el=>{const s=getComputedStyle(el);return {label:(el.textContent||'').trim().slice(0,80),
            selected:el.getAttribute('aria-checked')||el.getAttribute('aria-pressed'),
            widths:['Top','Right','Bottom','Left'].map(x=>parseFloat(s['border'+x+'Width']))};})
          .filter(x=>x.widths.some(w=>w>0)).slice(0,20));
      if(!baseline)for(const state of states)for(const width of state.widths.filter(w=>w>0))assert.equal(width,1,f.label+' '+state.label+' selected-state border changed thickness');
      results.families.push({route:f.hash,label:f.label,samples,states});
    }
  }finally{
    if(original)await page.setViewportSize(original);
    await route('#/','Home');
  }
  return results;
};
