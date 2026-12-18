import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {gitlabMergeRequestUrl,gitlabPipelinesUrl,normalizeGitLab,observeGitLab} from '../server/gitlab-observations.mjs';
import {evidenceCurrent} from '../server/delivery.mjs';
import {syntheticHandoff} from './gitlab-handoff-fixture.mjs';

const project=90382411,iid=17;
const head='b'.repeat(40),next='c'.repeat(40);
const stamp=(ms=0)=>new Date(Date.now()+ms).toISOString();
function metadata(id,commit=head,status='success',pipelineId=100){
 return {mr:{status:200,body:{iid,project_id:project,source_project_id:project,target_project_id:project,target_branch:'main',
  state:'opened',draft:true,sha:commit,description:`Synthetic evidence\nPandora-Delivery: ${id}`}},
 pipelines:{status:200,body:[{id:pipelineId,project_id:project,sha:commit,ref:`refs/merge-requests/${iid}/head`,status}]}};
}

test('synthetic Pandora ticket tracks MR and CI failure then newer commit success without delivery state changes',async()=>{
 const f=await syntheticHandoff();
 assert.equal((await f.link(iid)).status,200);
 const poll=await f.targets();
 const [target]=poll.body.gitlab;
 assert.equal(target.jobId,f.id);
 assert.deepEqual(poll.body.pulls,[]);
 assert.equal(gitlabMergeRequestUrl(target.iid),'https://gitlab.com/api/v4/projects/90382411/merge_requests/17');
 assert.equal(gitlabPipelinesUrl(target.iid),'https://gitlab.com/api/v4/projects/90382411/merge_requests/17/pipelines?per_page=20');
 const failed={...target,...metadata(f.id,head,'failed')};
 const first=stamp(10),second=stamp(100);
 assert.equal((await f.complete([failed],first)).body.gitlabApplied,1);
 assert.equal((await f.context()).body.gitlabObservation.pipeline.status,'failed');
 const passing={...target,...metadata(f.id,next,'success',101)};
 assert.equal((await f.complete([passing],second)).body.gitlabApplied,1);
 assert.equal((await f.complete([failed],first)).body.gitlabApplied,0);
 assert.equal((await f.complete([passing],second)).body.gitlabApplied,0);
 const context=(await f.context()).body;
 assert.equal(context.gitlabObservation.correlationVerified,true);
 assert.equal(context.gitlabObservation.headSha,next);
 assert.deepEqual(context.gitlabObservation.pipeline,{id:101,status:'success',sha:next,url:'https://gitlab.com/meids-engineering/meids-app/-/pipelines/101'});
 assert.equal(context.state,'prepared');
 assert.equal(context.pullObservation,undefined);
 assert.equal(f.snapshot.issues[0].status,'reported');
 assert.deepEqual(f.snapshot.runs,[]);
});

test('rejects wrong scope, unmarked MR, non-MR or old-head CI, and unavailable evidence',()=>{
 const row={iid,jobId:'synthetic',...metadata('synthetic')};
 assert.throws(()=>gitlabMergeRequestUrl('https://unrelated.invalid'));
 for(const field of ['project_id','source_project_id','target_project_id','target_branch','iid']){
  const wrong=structuredClone(row);wrong.mr.body[field]=42;
  assert.equal(normalizeGitLab(wrong).stale,true);
 }
 const unmarked=structuredClone(row);unmarked.mr.body.description='Quoted marker: Pandora-Delivery: synthetic';
 assert.equal(normalizeGitLab(unmarked).correlationVerified,false);
 assert.equal(normalizeGitLab(unmarked).pipeline,null);
 for(const bad of [{sha:next},{ref:'main'},{project_id:42},{status:'invented'}]){
  const wrong=structuredClone(row);Object.assign(wrong.pipelines.body[0],bad);
  assert.equal(normalizeGitLab(wrong).pipeline,null);
 }
 const outage=structuredClone(row);outage.pipelines={status:403};
 assert.equal(normalizeGitLab(outage).stale,true);
 assert.equal(normalizeGitLab(outage).pipeline,null);
});

test('in-flight observations are rejected on relink, disconnection, cancellation or changed issue evidence',async()=>{
 const f=await syntheticHandoff();
 await f.link(iid);
 const [target]=(await f.targets()).body.gitlab;
 const row={...target,...metadata(f.id)};
 for(const mutate of [s=>s.deliveries[0].gitlabLink.revision++,s=>s.projects[0].pipelineConnection.enabled=false,
  s=>s.deliveries[0].state='cancelled',s=>s.issues[0].description='changed evidence']){
  const s=structuredClone(f.snapshot);mutate(s);
  assert.equal(observeGitLab(s,[row],stamp(10),evidenceCurrent),0);
  assert.equal(s.deliveries[0].gitlabObservation,undefined);
 }
 assert.equal((await f.link(iid,1)).status,409);
});

test('only an editor can link the MR, and disconnected evidence cannot appear as current CI',async()=>{
 const f=await syntheticHandoff();
 const snapshot=structuredClone(f.snapshot);snapshot.members[0].role='viewer';
 const viewer=await syntheticHandoff(snapshot);
 assert.equal((await viewer.link(iid)).status,403);
 assert.equal((await f.request('/automation/pipelines/targets','POST',{})).status,404);
 await f.link(iid);
 const poll=await f.targets();
 await f.complete([{...poll.body.gitlab[0],...metadata(f.id)}],stamp(10));
 const job=(await f.context()).body;
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const data={project:{pipelineConnection:{enabled:true,revision:1}}};
 const render=runInNewContext(src.slice(src.indexOf('function githubPullStatus('),src.indexOf('function deliveryTargetStatus('))+'\ndeliveryPullStatus',
  {esc:String,isEditor:()=>true,data});
 const current=render(job);
 assert.match(current,/merge_requests\/17/);
 assert.match(current,/pipelines\/100/);
 assert.match(current,/handoff marker verified/);
 data.project.pipelineConnection.enabled=false;
 assert.match(render(job),/stale observation/);
 assert.doesNotMatch(render(job),/pipelines\/100|Change GitLab MR/);
});
