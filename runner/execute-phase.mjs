import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assessEvidence} from './assess-evidence.mjs';
import {resolveMeidsEvidencePlan} from './evidence/meids-catalog.mjs';
import {runEvidence} from '../scripts/run-delivery-tests.mjs';
import {assertEventId} from './protocol.mjs';

export async function executePhase({phase,job,execute,send,assess=assessEvidence,planFor=resolveMeidsEvidencePlan}){
 if(!['reproduction','candidate','post_deployment'].includes(phase))throw Error('Invalid execution phase');
 const ready=assess(job,phase);if(!ready.ready)throw Error(ready.reason);
 const targets=phase==='post_deployment'?job.verificationBasis?.targets:[null];
 if(!targets?.length)throw Error('Verified deployment targets missing');
 const reports=[];
 for(const target of targets)for(const kind of phase==='reproduction'?['regression']:['regression','integration','browser']){
  await send('status');await send('renew');
  const plan=planFor(job,{phase,kind,environment:target?.environment||'isolated-meids',targetId:target?.targetId});
  const report=await execute(plan);await send('report',report);reports.push(report);
  if(phase==='reproduction'){
   if(report.exitCode===0||!report.tests.some(t=>t.result==='failed'))throw Error('Original defect was not reproduced');
  }else if(report.exitCode!==0||report.tests.some(t=>t.result!=='passed'))throw Error('Functional acceptance failed');
 }
 return reports;
}

async function main(){
 const args=process.argv.slice(2),get=k=>args[args.indexOf(k)+1];
 const eventId=assertEventId(get('--event-id')),phase=get('--phase');
 const file=resolve('.runner/private',eventId+'-handoff.json');
 const {job}=JSON.parse(await readFile(file,'utf8'));
 const bridge=async(op,report)=>{
  const a=['runner/bridge.mjs',op,'--event-id',eventId];
  if(report){const p=resolve('.runner/private',eventId+'-report.json');await writeFile(p,JSON.stringify(report),{mode:0o600});a.push('--file',p);}
  execFileSync(process.execPath,a,{stdio:['ignore','ignore','pipe']});
 };
 const sha=phase==='reproduction'?job.baseSha:phase==='candidate'?job.pullObservation?.headSha:job.verificationBasis?.targets[0]?.commit;
 if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Pinned application commit missing');
 execFileSync('git',['-C','source','fetch','origin',sha],{stdio:'pipe'});
 const checkout=resolve('.runner/private','checkout-'+phase);
 execFileSync('git',['-C','source','worktree','add','--detach',checkout,sha],{stdio:'pipe'});
 await executePhase({phase,job,send:bridge,execute:async plan=>(await runEvidence({checkout,harness:'.',handoff:job,plan,outputRoot:'.runner/private/results'})).report});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
