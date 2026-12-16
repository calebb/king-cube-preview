const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium,webkit}=require('playwright'),{boot,sampleSignIn,checkDismissal}=require('../review/interaction-consistency/check-dismissal.cjs'),checkStrokes=require('../review/interaction-consistency/check-strokes.cjs'),checkPrices=require('../review/interaction-consistency/check-prices.cjs');
const output=path.resolve('evidence/interaction-consistency'),hash=text=>crypto.createHash('sha256').update(text).digest('hex');
async function main(){
 fs.mkdirSync(output,{recursive:true});const expected=hash(fs.readFileSync('index.html','utf8')),base=process.env.PREVIEW_URL||'https://calebb.github.io/king-cube-preview/',report={commit:process.env.GITHUB_SHA,expected};
 let matched=false;for(let n=0;n<12;n++){const response=await fetch(base);if(response.ok&&hash(await response.text())===expected){matched=true;report.plainURLMatched=true;report.cache={etag:response.headers.get('etag'),age:response.headers.get('age'),cacheControl:response.headers.get('cache-control')};break;}await new Promise(r=>setTimeout(r,2500));}assert(matched,'Plain preview URL is serving a stale build');console.log('PLAIN_LIVE_BUILD_MATCH='+expected);
 const url=new URL(base);url.searchParams.set('release',process.env.GITHUB_SHA||expected.slice(0,12));const target=url.href;
 const snap=async(page,name,selector)=>{const item=selector?page.locator(selector).filter({visible:true}).first():page;await item.screenshot({path:path.join(output,name+'.png')});if(/signin-after-(390|1440)$|strokes-account-(390|1440)-after$|price-after-1440$/.test(name))console.log('KC_CONSISTENCY_VISUAL_'+name+'='+(await item.screenshot({type:'jpeg',quality:78})).toString('base64'));};
 const browser=await chromium.launch({headless:true});let safari;
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});await boot(page,target);await sampleSignIn(page);report.strokes=await checkStrokes(page,snap);console.log('LIVE_STROKE_METRICS='+JSON.stringify(report.strokes.account.map(x=>({viewport:x.viewport,upcoming:x.upcoming,history:x.history,billing:x.billing}))));await page.close();
  for(const width of [390,1440]){const price=await browser.newPage({viewport:{width,height:900},hasTouch:width<600});await boot(price,target);report['prices'+width]=await checkPrices(price,snap);await price.close();}
  report.dismissal=await checkDismissal(browser,target,snap);
  safari=await webkit.launch({headless:true});report.webkitDismissal=await checkDismissal(safari,target,snap,{widths:[390],touch:true});
  console.log('LIVE_INTERACTION_PASS='+JSON.stringify({expected,dismissal:report.dismissal,webkitDismissal:report.webkitDismissal,strokes:report.strokes.account.map(x=>x.viewport.width),exactPrices:true}));
 }finally{if(safari)await safari.close();await browser.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
