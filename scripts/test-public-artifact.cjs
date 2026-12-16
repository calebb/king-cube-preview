'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {validatePublicArtifact,validateData,dataFromProgram,privateArrays}=require('./validate-public-artifact.cjs');
const checked=validatePublicArtifact(fs.readFileSync('index.html','utf8'));
for(const key of privateArrays){const data=structuredClone(checked.data);data[key]=[{privateCanary:'blocked'}];assert.throws(()=>validateData(data),key);}
for(const mutate of [d=>d.internalSecret='blocked',d=>d.CONFIG.internalSecret='blocked',d=>d.PRODUCTS[0].internalSecret='blocked',d=>d.MASTERCLASS[0].lessons[0].reading.internalSecret='blocked',d=>d.VENUES[0].gateCode='blocked',d=>d.ACCOUNT={email:'blocked@example.test'}]){
 const data=structuredClone(checked.data);mutate(data);assert.throws(()=>validateData(data));
}
globalThis.publicCanary=false;
assert.throws(()=>dataFromProgram('(function(){window.KC_DATA={};globalThis.publicCanary=true;window.dispatchEvent(new Event("kc-data-ready"));})();'));
assert.equal(globalThis.publicCanary,false);
console.log('Public predeploy gate and private/nested/executable canaries passed.');
