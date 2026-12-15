import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateTestSession} from '../runner/test-session.mjs';
const now=Date.parse('2026-12-07T10:00:00Z'),principalId='11111111-1111-4111-8111-111111111111',targetOrigin='https://qa.example.test';
const fixture=()=>({schemaVersion:1,tenantId:'213a6ca3-4808-4047-8aca-814d2cde4474',principalId,targetOrigin,issuedAt:new Date(now-60000).toISOString(),expiresAt:new Date(now+3600000).toISOString(),storageState:{cookies:[{name:'synthetic',value:'fixture-only',domain:'qa.example.test',secure:true,expires:-1}],origins:[]}});
const validate=v=>validateTestSession(JSON.stringify(v),{targetOrigin,principalId,now});
test('dedicated QA session is bound to the exact identity, tenant and target',()=>{
 assert.equal(validate(fixture()).principalId,principalId);
 for(const mutate of [s=>s.principalId='22222222-2222-4222-8222-222222222222',s=>s.tenantId='other',s=>s.targetOrigin='https://other.example.test']){const s=fixture();mutate(s);assert.throws(()=>validate(s),/mismatch/);}
});
test('expired, unbounded and cross-origin sessions block without leaking credentials',()=>{
 for(const mutate of [s=>s.expiresAt=new Date(now).toISOString(),s=>s.expiresAt=new Date(now+86400000).toISOString(),s=>s.storageState.cookies[0].domain='.example.test',s=>s.storageState.cookies[0].secure=false,s=>s.storageState.origins.push({origin:'https://login.microsoftonline.com',localStorage:[]}),s=>s.storageState.cookies[0].expires=1]){
  const s=fixture();mutate(s);assert.throws(()=>validate(s),e=>!e.message.includes('fixture-only')&&e.message.includes('blocked'));
 }
});
test('a session secret is required and malformed input never appears in errors',()=>{
 assert.throws(()=>validateTestSession(undefined,{}),/Missing/);
 assert.throws(()=>validateTestSession('sensitive malformed text',{}),e=>!e.message.includes('sensitive'));
});
