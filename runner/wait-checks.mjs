import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {assertEventId,SOURCE_REPOSITORY} from './protocol.mjs';
const eventId=assertEventId(process.argv[process.argv.indexOf('--event-id')+1]);
const state=JSON.parse(await readFile(`.runner/private/${eventId}-handoff.json`,'utf8'));
const publication=state.publication||state.job.publication;
const head=publication?.headSha;
if(!Number.isSafeInteger(publication?.pullNumber)||publication.pullNumber<1)throw Error('Confirmed PR number missing');
if(!/^[a-f0-9]{40}$/.test(head||''))throw Error('Confirmed publication missing');
// This wait is advisory. The n8n receiver independently rechecks enforced protection,
// exact PR/base/head and every protected check immediately before a single merge attempt.
for(let attempt=0;attempt<30;attempt++){
 for(const op of ['status','renew'])execFileSync(process.execPath,['runner/bridge.mjs',op,'--event-id',eventId],{stdio:['ignore','ignore','pipe']});
 const r=await fetch(`https://api.github.com/repos/${SOURCE_REPOSITORY}/commits/${head}/check-runs?per_page=100`,{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Required check observation unavailable: '+r.status);
 const data=await r.json();
 if(data.total_count!==data.check_runs?.length)throw Error('Incomplete check observation');
 const checks=['Me.IDs pull request validation','validate'].map(name=>data.check_runs.filter(c=>c.name===name&&c.head_sha===head&&c.app?.id===15368).sort((a,b)=>b.id-a.id)[0]);
 if(checks.some(c=>c?.status==='completed'&&c.conclusion!=='success'))throw Error('Required CI failed');
 if(checks.every(c=>c?.status==='completed'&&c.conclusion==='success')){
  const pull=await fetch(`https://api.github.com/repos/${SOURCE_REPOSITORY}/pulls/${publication.pullNumber}`,{signal:AbortSignal.timeout(20000)});
  if(!pull.ok)throw Error('Pull observation unavailable: '+pull.status);
  const pr=await pull.json();
  if(pr.head?.sha!==head||pr.base?.sha!==state.job.baseSha||pr.state!=='open'||pr.draft)throw Error('Published revision changed');
  if(pr.mergeable===true&&pr.mergeable_state==='clean')process.exit(0);
 }
 await new Promise(r=>setTimeout(r,20000));
}
throw Error('Timed out waiting for required CI; no merge attempted');
