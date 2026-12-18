import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {syntheticHandoff} from '../tests/gitlab-handoff-fixture.mjs';
import {gitlabMergeRequestUrl,gitlabPipelinesUrl} from '../server/gitlab-observations.mjs';

const [mode,fixturePath,iidArg,replayPath]=process.argv.slice(2);
if(mode==='prepare'){
 const fixture=await syntheticHandoff();
 await writeFile(fixturePath,JSON.stringify({id:fixture.id,snapshot:fixture.snapshot}),{flag:'wx'});
 console.log('Synthetic handoff marker: Pandora-Delivery: '+fixture.id);
}else if(mode==='observe'){
 const iid=Number(iidArg);
 assert.ok(Number.isSafeInteger(iid)&&iid>0);
 const fixture=JSON.parse(await readFile(fixturePath,'utf8'));
 const f=await syntheticHandoff(fixture.snapshot);
 assert.equal((await f.link(iid)).status,200);
 const poll={...(await f.targets()).body,initial:[],details:[],targets:[]};
 const dir=await mkdtemp(join(tmpdir(),'pandora-collector-rehearsal-'));
 try{
  const path=join(dir,'workflow.json');
  execFileSync(process.execPath,['scripts/pipeline-workflow.mjs'],{env:{...process.env,PANDORA_PIPELINE_STORE_ID:'synthetic-store-only',PANDORA_PIPELINE_WORKFLOW_OUTPUT:path,PANDORA_GITLAB_READ_CREDENTIAL_ID:'isolated-rehearsal'}});
  const workflow=JSON.parse(await readFile(path,'utf8'));
  const node=name=>workflow.nodes.find(n=>n.name===name);
  const prior={'Prepare observation':[{json:poll}]};
  const run=(name,input)=>{
   prior[name]=runInNewContext(`(function(){${node(name).parameters.jsCode}\n})()`,{$json:input[0].json,$input:{all:()=>input},$:n=>({all:()=>prior[n],first:()=>prior[n][0]})});
   return prior[name];
  };
  const replay=replayPath?JSON.parse(await readFile(replayPath,'utf8')):null;
  const token=process.env.PANDORA_GITLAB_REHEARSAL_TOKEN;
  assert.ok(replay||token,'Read-only rehearsal credential is not configured');
  const fetchRead=async(name,url,expected,body)=>{
   assert.equal(url,expected); assert.equal(node(name).parameters.method,'GET');
   assert.equal(node(name).parameters.options.redirect.redirect.followRedirects,false);
   if(replay)return {json:{statusCode:200,body}};
   const response=await fetch(url,{method:'GET',redirect:'error',headers:{'PRIVATE-TOKEN':token,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
   return {json:{statusCode:response.status,body:response.ok?await response.json():null}};
  };
  if(!replay){
   const result=await fetch('https://gitlab.com/api/v4/personal_access_tokens/self',{headers:{'PRIVATE-TOKEN':token},redirect:'error',signal:AbortSignal.timeout(15000)});
   assert.equal(result.status,200,'Unable to verify token scope');
   const info=await result.json();
   assert.deepEqual(info.scopes,['read_api'],'Rehearsal requires read_api only');
  }
  const [mrPlan]=run('Plan GitLab MR reads',prior['Prepare observation']);
  const mr=await fetchRead('Read GitLab MRs',mrPlan.json.url,gitlabMergeRequestUrl(iid),replay?.mr);
  const [pipelinePlan]=run('Plan GitLab pipeline reads',[mr]);
  const pipelines=await fetchRead('Read GitLab pipelines',pipelinePlan.json.url,gitlabPipelinesUrl(iid),replay?.pipelines);
  const [joined]=run('Join GitLab evidence',[pipelines]);
  assert.equal((await f.complete(joined.json.gitlab,joined.json.observedAt)).body.gitlabApplied,1);
  const job=(await f.context()).body;
  assert.equal(job.gitlabObservation.correlationVerified,true);
  assert.equal(job.gitlabObservation.pipeline.status,'success');
  assert.equal(job.gitlabObservation.headSha,job.gitlabObservation.pipeline.sha);
  assert.equal(job.state,'prepared');
  assert.equal(f.snapshot.issues[0].status,'reported');
  assert.equal(f.snapshot.runs.length,0);
  console.log(JSON.stringify({transport:replay?'connector-replay':'read-only-service-token',mr:iid,pipeline:job.gitlabObservation.pipeline.id,status:'passed',ticketStatus:'reported',functionalRuns:0}));
 }finally{await rm(dir,{recursive:true,force:true});}
}else throw Error('Usage: prepare <fixture> | observe <fixture> <MR IID> [connector replay file]');
