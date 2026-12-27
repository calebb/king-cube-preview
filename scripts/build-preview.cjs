const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const html=fs.readFileSync('index.html','utf8');const {validatePublicArtifact,validateFavicon}=require('./validate-public-artifact.cjs');const {manifest,data:d}=validatePublicArtifact(html);const favicon=validateFavicon(fs.readFileSync('favicon.svg','utf8'));
console.log('PUBLIC_HTML_SHA256='+crypto.createHash('sha256').update(html).digest('hex'));
for(const text of ['Gate code 4412','cus_SIMULATED_1042','GA-STE-2019-88213','miles@kimballhouse.com'])assert(!html.includes(text),text);
fs.mkdirSync('_site',{recursive:true});fs.copyFileSync('index.html','_site/index.html');fs.writeFileSync('_site/favicon.svg',favicon);fs.writeFileSync('_site/.nojekyll','');let count=0;for(const file of fs.readdirSync('assets-source')){for(const asset of JSON.parse(fs.readFileSync(path.join('assets-source',file),'utf8'))){assert(/^(media|assets)\//.test(asset.path)&&!asset.path.includes('..'));const target=path.resolve('_site',asset.path);assert(target.startsWith(path.resolve('_site')+path.sep));const bytes=Buffer.from(asset.base64,'base64');const text=bytes.toString('latin1').replaceAll('\0','');assert(!/[A-Za-z]:[\\/]+(?:Users|Program Files|Documents)[\\/]|\\AppData\\/i.test(text),asset.path+' private metadata');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);count++;}}assert.equal(count,302);console.log('Built marketing-only preview; 302 media files; private account and operations records absent.');

const study=fs.readFileSync('hero-study/index.html','utf8');assert(!study.includes('window.KC_DATA'),'Study must remain standalone');assert(study.includes('heroStudyDiagnostics'));fs.mkdirSync('_site/hero-study',{recursive:true});fs.writeFileSync('_site/hero-study/index.html',study);

// A bounded, standalone comparison requested by the site owner.
const markerStudy=fs.readFileSync('marker-study/index.html','utf8');
assert(!markerStudy.includes('window.KC_DATA'),'Marker study must remain standalone');
assert(markerStudy.includes('data-direction="capsule"')&&markerStudy.includes('prefers-reduced-motion'),'Marker study contract missing');
for(const file of ['index.html','fonts/hanken.woff2','fonts/OFL.txt']){
 const target=path.join('_site/marker-study',file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join('marker-study',file),target);
}
