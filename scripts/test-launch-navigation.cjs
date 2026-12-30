'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {validatePublicArtifact}=require('./validate-public-artifact.cjs');
const {template}=validatePublicArtifact(fs.readFileSync('index.html','utf8'));
// Exercise the actual exported link definitions, without executing application code.
const links=name=>[...template.match(new RegExp(name+'\\(\\) \\{ return \\[(.*?)\\]; \\}'))[1].matchAll(/label: '([^']+)', href: '([^']+)'/g)].map(m=>({label:m[1],href:m[2]}));
assert.deepEqual(links('NAV_LEFT'),[{label:'Ice',href:'#/ice'},{label:'Restaurants',href:'#/restaurants'},{label:'The Club',href:'#/club'}]);
assert.deepEqual(links('NAV_RIGHT'),[{label:'About',href:'#/about'}]);
const footers=[...template.matchAll(/<footer\b[\s\S]*?<\/footer>/g)];
assert(footers.length>0,'Footer markup must be tested');
for(const footer of footers)assert(!/href="#\/learn(?:\/|"|\?)/.test(footer[0]),'Learn must not appear in launch footer navigation');
assert(template.includes('data-screen-label="Learn"'),'Deferred Learn screen must remain');
assert(template.includes("route === 'learn'"),'Learn routing must remain');
console.log('Launch navigation contract passed; Learn screen and route preserved.');
