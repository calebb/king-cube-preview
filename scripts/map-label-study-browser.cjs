'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const liveMode=!!process.env.PREVIEW_URL;
const root=path.resolve(liveMode?'marker-study':'review/map-label-study'),output=path.resolve('review/map-label-study/browser');
const report={source:process.env.PRIVATE_SOURCE_SHA||process.env.GITHUB_SHA,deployment:liveMode?process.env.GITHUB_SHA:null,previewURL:process.env.PREVIEW_URL||null,scenarios:[],motion:[],failures:[]};
async function main(){
 fs.mkdirSync(output,{recursive:true});
 const server=http.createServer((req,res)=>{
  let url;try{url=new URL(req.url,'http://localhost');}catch(_){res.writeHead(400).end();return;}
  let pathname;try{pathname=decodeURIComponent(url.pathname);}catch(_){res.writeHead(400).end();return;}
  const filename=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!filename.startsWith(root+path.sep)||!fs.existsSync(filename)||!fs.statSync(filename).isFile()){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',filename.endsWith('.woff2')?'font/woff2':filename.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');fs.createReadStream(filename).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=process.env.PREVIEW_URL||'http://127.0.0.1:'+server.address().port+'/';
 try{
  for(const [engine,type]of [['chromium',chromium],['webkit',webkit]]){
   const browser=await type.launch({headless:true});
   try{
    for(const width of [320,390,768,1440]){
     const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,reducedMotion:'no-preference'}),page=await context.newPage();
     const errors=[];page.on('pageerror',error=>errors.push(error.message));
     try{
      await page.goto(base);await page.evaluate(()=>document.fonts.ready);
      assert.match(await page.getByTestId('font-status').innerText(),/Hanken Grotesk loaded/);
      for(const name of ['short','long','unbroken'])for(const position of ['center','left','right','top']){
       await page.getByTestId('name-select').selectOption(name);await page.getByTestId('position-select').selectOption(position);
       await page.evaluate(()=>new Promise(requestAnimationFrame));
       const geometry=await page.evaluate(()=>{
        const rect=element=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
        return [...document.querySelectorAll('.option')].map(option=>({type:option.dataset.direction,map:rect(option.querySelector('.map')),dot:rect(option.querySelector('.selected-dot')),label:rect(option.querySelector('.label-position')),side:option.querySelector('.label-position').dataset.side,text:option.querySelector('.venue-name').textContent}));
       });
       for(const item of geometry){
        assert(item.label.x>=item.map.x+11.5&&item.label.right<=item.map.right-11.5,JSON.stringify(item));
        assert(item.label.y>=item.map.y+11.5&&item.label.bottom<=item.map.bottom-11.5,JSON.stringify(item));
        assert(item.label.width<=(width<600?176:208)+.5,JSON.stringify(item));
        const gap=item.side==='above'?item.dot.y-item.label.bottom:item.label.y-item.dot.bottom;assert(Math.abs(gap-12)<1,JSON.stringify(item));
        if(position==='top')assert.equal(item.side,'below');
        if(name==='short'&&position!=='top')assert.equal(item.side,'above');
       }
       report.scenarios.push({engine,width,name,position,geometry});
      }
      await page.getByTestId('name-select').selectOption('short');await page.getByTestId('position-select').selectOption('center');
      await page.getByTestId('replay').click();
      const animations=await page.evaluate(()=>document.getAnimations().map(a=>({className:a.effect.target.className,frames:a.effect.getKeyframes().map(f=>({opacity:f.opacity,transform:f.transform}))})));
      assert(animations.length>=3);assert(animations.every(a=>/label-face|rule|dot-face/.test(a.className)));assert(!animations.some(a=>/venue-name|label-position/.test(a.className)));
      report.motion.push({engine,width,animations});
      await page.waitForTimeout(280);
      await page.screenshot({path:path.join(output,engine+'-'+width+'.png'),fullPage:true});
      if(engine==='chromium'&&[390,1440].includes(width))console.log('KC_MAP_STUDY_VISUAL_'+width+'='+(await page.screenshot({type:'jpeg',quality:82,fullPage:true})).toString('base64'));
      await page.getByTestId('choose-ticket').check();assert.match(await page.getByTestId('selection-summary').innerText(),/Ice ticket/);
      await page.getByTestId('motion-toggle').check();assert(await page.getByTestId('replay').isDisabled());assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
      await page.getByTestId('motion-toggle').uncheck();await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('[data-testid="replay"]').disabled);assert(await page.getByTestId('replay').isDisabled());assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
      assert.deepEqual(errors,[]);
     }catch(error){report.failures.push({engine,width,error:error.stack});await page.screenshot({path:path.join(output,'failure-'+engine+'-'+width+'.png'),fullPage:true}).catch(()=>{});}
     finally{await context.close();}
    }
   }finally{await browser.close();}
  }
 }finally{await new Promise(resolve=>server.close(resolve));fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));}
 assert.equal(report.failures.length,0,JSON.stringify(report.failures));
 console.log('MAP_LABEL_STUDY_PASS='+JSON.stringify({source:report.source,scenarios:report.scenarios.length,motion:report.motion.length,failures:report.failures.length}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
