'use strict';
// Independent publication gate. Decode data, never execute a manifest program.
const assert=require('node:assert/strict'),{gunzipSync}=require('node:zlib');
const privateArrays=['STAFF','BILLING_PROFILES','PRICING_RULES','STANDING_ORDERS','DELIVERIES','INVOICES','REMINDERS','INVENTORY','OPS_DELIVERIES','AUDIT','PENDING_ACCOUNTS','STAMPS','MACHINES','CYCLES','SENSORS','HUBS','ROOMS','INCIDENTS','MESSAGES','PROTOTYPE_AWARD_GRANTS','PROTOTYPE_AWARD_DRAFTS'];
const text=v=>typeof v==='string'&&v.length<=50000&&!v.includes('\0');
const number=v=>typeof v==='number'&&Number.isFinite(v);
const bool=v=>typeof v==='boolean',nil=v=>v===null;
const nullable=spec=>(v,p)=>v===null||check(spec,v,p);
const array=(spec,max=1000)=>(v,p)=>Array.isArray(v)&&v.length<=max&&v.every((item,i)=>check(spec,item,p+'['+i+']'));
function object(fields,required=[]){return (v,p)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(fields,k)&&check(fields[k],v[k],p+'.'+k))&&required.every(k=>Object.hasOwn(v,k));}
function check(spec,v,p){assert(spec(v,p), 'Public schema violation: '+p);return true;}
const strings=array(text),numbers=array(number,2);
const price=object({weekly:number,biweekly:number,monthly:number,once:number},['weekly','biweekly','monthly','once']);
const product=object(Object.assign(Object.fromEntries(['id','name','shape','glass','unit','units','dims','dimsShort','glassFit','description','image','tagline','blurb','pairs'].map(k=>[k,text])),
 {quantityPerBag:number,volumeOz:number,w:number,h:number,imageIsStandIn:bool,benefits:strings,uses:strings,priceByFrequency:price}),['id','name','priceByFrequency']);
const reading=object({title:text,body:text,related:object({slug:text,label:text},['slug','label'])},['title','body']);
const lesson=object({id:text,number:text,title:nullable(text),reading,titleStatus:text,outlineStatus:text,guideStatus:text,experimentStatus:text,mediaStatus:text,minutes:nullable(numbers),videoUrl:nullable(text),summary:text},['id','reading']);
const chapter=object({n:number,id:text,title:text,readingLabel:text,titleStatus:text,titleStatusNote:text,minutesEstimate:nullable(numbers),lessons:array(lesson,100),outlineStatus:text,estimateNote:text},['id','lessons']);
const press=object(Object.assign(Object.fromEntries(['id','publication','headline','date','group','kind','url','datePrecision','verificationUrl','provenanceUrl'].map(k=>[k,text])),{priority:number,verified:bool,canonicalUrl:nullable(text),media:nil}),['id','publication']);
const venue=object({id:text,name:text,type:text,hood:text,address:text,lat:number,lng:number,verified:v=>v===true,logo:nullable(text),site:nullable(text),ig:nullable(text)},['id','name','verified']);
const config=object({
 minimumOrderCents:nullable(number),minimumOrderBags:nullable(number),deliveryFeeCents:number,freeDeliveryOverCents:nullable(number),
 leadTimeHours:number,changeCutoffHours:number,changeCutoffLocalTime:text,pickupLocation:text,pickupHours:nullable(text),
 deliveryZones:array(object({id:text,label:text,feeCents:nullable(number)},['id','label','feeCents']),100),holidayClosures:array(text,400),taxRateBps:nullable(number),
 currency:v=>v==='usd',stampFeeCents:number,stampEligibleProductIds:strings,stampMaxFileBytes:number,stampFormats:strings,
 stampLeadTimeHours:nullable(number),stampRevisionCutoffHours:nullable(number),warehouseTimeZone:text
});
const roles={
 guest:{label:'Guest',scope:'public',can:[]},
 owner:{label:'Owner',scope:'account',can:['order','edit_standing','view_billing','pay_invoice','manage_users','edit_listing','manage_reminders']},
 orderer:{label:'Ordering contact',scope:'account',can:['order','edit_standing','manage_reminders']},
 billing:{label:'Billing contact',scope:'account',can:['view_billing','pay_invoice']}
};
const dataFields={
 PRODUCTS:array(product,100),FREQUENCIES:array(object({id:text,label:text,note:text,recurring:bool,perYear:number,days:number},['id','label']),10),
 MASTERCLASS:array(chapter,100),PRESS_COVERAGE:array(press,200),LOGOS:array(object({name:text,src:text,w:number,h:number},['name','src']),100),
 IMG:text,FULFILLMENT_STATES:array(object({id:text,label:text},['id','label']),100),TODAY:text,NOW_ISO:text,
 CONFIG:config,VENUES:array(venue),ACCOUNT:nil,ROLES:v=>{assert.deepEqual(v,roles);return true;},
 ...Object.fromEntries(privateArrays.map(k=>[k,v=>Array.isArray(v)&&v.length===0]))
};
function validateData(value){check(object(dataFields,Object.keys(dataFields)),value,'KC_DATA');return value;}
function scriptPayload(html,kind){
 const pattern=new RegExp('<script type="__bundler/'+kind+'">([\\s\\S]*?)</script>','g'),matches=[...html.matchAll(pattern)];
 assert.equal(matches.length,1,'Exactly one '+kind+' payload required');return JSON.parse(matches[0][1]);
}
function decode(entry){
 assert(entry&&typeof entry.data==='string'&&entry.data.length<=4*1024*1024,'Invalid data asset');
 assert(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(entry.data),'Noncanonical data encoding');
 const bytes=Buffer.from(entry.data,'base64');
 return (entry.compressed?gunzipSync(bytes,{maxOutputLength:2*1024*1024}):bytes).toString('utf8');
}
function dataFromProgram(source){
 const prefix='(function(){window.KC_DATA=',suffix=';window.dispatchEvent(new Event("kc-data-ready"));})();';
 assert(source.startsWith(prefix)&&source.endsWith(suffix),'Unexpected public data program');
 const json=source.slice(prefix.length,-suffix.length),value=JSON.parse(json);
 // Reject duplicate/hidden fields or extra code. Match the exporter's canonical ASCII JSON.
 const canonical=JSON.stringify(value).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 assert.equal(json,canonical,'Noncanonical public data JSON');return validateData(value);
}
const expectedFavicon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">\n<rect width="64" height="64" rx="15" fill="#1e3fc8"/>\n<path fill="#dcedff" d="M32 6 56 18 32 30 8 18Z"/>\n<path fill="#fff" d="M8 22 30 33V58L8 46Z"/>\n<path fill="#9fcfff" d="M56 22 34 33V58L56 46Z"/>\n</svg>\n';
function validateFavicon(svg){
 assert(typeof svg==='string'&&svg===expectedFavicon,'Unexpected favicon.svg');
 assert(!/<script|on[a-z]+=|javascript:/i.test(svg),'Favicon must remain a static SVG');
 return svg;
}
function validatePublicArtifact(html){
 assert(typeof html==='string'&&Buffer.byteLength(html)<=20*1024*1024,'Invalid public artifact size');
 const manifest=scriptPayload(html,'manifest'),template=scriptPayload(html,'template');
 assert(manifest&&typeof manifest==='object'&&!Array.isArray(manifest)&&Object.keys(manifest).length<4096);
 const data=dataFromProgram(decode(manifest['a70388d1-75aa-4baf-b69a-2780c42645c3']));
 assert(typeof template==='string');
 const propsMatch=[...template.matchAll(/data-props="([^"]*)"/g)];assert.equal(propsMatch.length,1);
 const props=JSON.parse(propsMatch[0][1].replaceAll('&quot;','"'));
 assert.deepEqual(Object.keys(props).sort(),['$preview','identity','signedIn','viewport','persona','showPricing','animation','stampUploadFails','mobileView','role','checkoutPreview','publicPreview'].sort());
 assert.equal(props.identity.default,'Guest');assert.deepEqual(props.identity.options,['Guest']);
 assert.equal(props.signedIn.default,false);assert.equal(props.role.default,'guest');
 assert.deepEqual(props.role.options,['guest','owner','orderer','billing']);
 assert.equal(props.publicPreview.default,true);assert.equal(props.checkoutPreview.default,true);
 assert(!/<sc-if\s+value="{{ isOps }}"/.test(template),'Operations markup must be excluded');
 assert(!/<div\b[^>]*data-dlg="(?:production|artwork|pod|pricing|credit|adjust)"/.test(template),'Staff dialogs must be excluded');
 for(const entry of Object.values(manifest))if(entry.mime?.startsWith('font/')&&entry.data)assert(!/\s/.test(entry.data),'Font base64 whitespace');
 return {data,template,manifest};
}
module.exports={validatePublicArtifact,validateData,dataFromProgram,privateArrays,validateFavicon,expectedFavicon};
