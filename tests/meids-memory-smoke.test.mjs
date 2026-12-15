import test from 'node:test';
import assert from 'node:assert/strict';
import {checkScope, smoke} from '../runner/meids-memory-smoke.mjs';

const session = {status:'authenticated',provider:'microsoft_entra_id',
  user:{email:'intellectual.twin@eraneos.com'},permissions:{can_access_admin_cockpit:false},
  active_twin_id:'qa',allowed_twin_ids:['qa']};
const option = {label:'Test Twin',value:'qa',selected:true};
test('only the single QA workspace can receive the synthetic prompt',()=>{
  checkScope(session,[option]);
  for (const change of [{user:{email:'other@example.org'}},{status:'access_pending'},
    {permissions:{can_access_admin_cockpit:true}},{allowed_twin_ids:['qa','another']},
    {active_twin_id:'another'}]) assert.throws(()=>checkScope({...session,...change},[option]));
  for (const choices of [[],[option,option],[{...option,value:'other'}],[{...option,label:'Personal'}],
    [{...option,selected:false}]]) assert.throws(()=>checkScope(session,choices));
});
test('missing production session stops before browser launch',async()=>{
  await assert.rejects(smoke({}),/Missing or oversized/);
});
