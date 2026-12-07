import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executePhase} from '../runner/execute-phase.mjs';
const options=()=>({job:{verificationBasis:{targets:[{targetId:'production_frontend',environment:'production'}]}},assess:()=>({ready:true}),planFor:(_j,p)=>p,send:async()=>{},execute:async()=>({exitCode:0,tests:[{result:'passed'}]})});
test('phase execution reports actual baseline failure and rejects an unreproduced bug',async()=>{
 const calls=[],o=options();o.send=async(op)=>calls.push(op);
 await assert.rejects(executePhase({...o,phase:'reproduction'}),/not reproduced/);
 assert.deepEqual(calls,['status','renew','report']);
 assert.equal((await executePhase({...o,phase:'reproduction',execute:async()=>({exitCode:1,tests:[{result:'failed'}]})})).length,1);
});
test('candidate failure is reported and prevents later acceptance tests',async()=>{
 const calls=[],o=options();o.send=async(op)=>calls.push(op);
 await assert.rejects(executePhase({...o,phase:'candidate',execute:async()=>({exitCode:1,tests:[{result:'failed'}]})}),/acceptance failed/);
 assert.deepEqual(calls,['status','renew','report']);
});
test('verification executes regression, integration and browser per delivered target',async()=>{
 const plans=[],o=options();o.execute=async p=>{plans.push(p);return {exitCode:0,tests:[{result:'passed'}]};};
 await executePhase({...o,phase:'post_deployment'});
 assert.deepEqual(plans.map(p=>p.kind),['regression','integration','browser']);
 assert.ok(plans.every(p=>p.targetId==='production_frontend'&&p.environment==='production'));
});
test('missing harness and owner Stop prevent test execution or false reporting',async()=>{
 const o=options();o.execute=async()=>assert.fail('Must not execute');
 await assert.rejects(executePhase({...o,phase:'candidate',assess:()=>({ready:false,reason:'Missing identity'})}),/Missing identity/);
 await assert.rejects(executePhase({...o,phase:'candidate',send:async()=>{throw Error('Owner stopped');}}),/Owner stopped/);
});
