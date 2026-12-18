import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {syntheticHandoff} from './gitlab-handoff-fixture.mjs';

test('generated worker uses fixed GET paths and feeds correlated GitLab evidence through the store callback',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'pandora-gitlab-workflow-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const output=join(dir,'workflow.json');
 const env={...process.env,PANDORA_PIPELINE_STORE_ID:'fixture-store',PANDORA_PIPELINE_WORKFLOW_OUTPUT:output,PANDORA_GITLAB_READ_CREDENTIAL_ID:'fixture-credential'};
 execFileSync(process.execPath,['scripts/pipeline-workflow.mjs'],{env});
 const w=JSON.parse(await readFile(output,'utf8'));
 const node=name=>w.nodes.find(n=>n.name===name);
 for(const name of ['Read GitLab MRs','Read GitLab pipelines']){
  assert.equal(node(name).parameters.method,'GET');
  assert.equal(node(name).parameters.options.redirect.redirect.followRedirects,false);
  assert.deepEqual(node(name).credentials.httpHeaderAuth,{id:'fixture-credential',name:'Pandora GitLab read-only'});
 }
 assert.equal(w.settings.saveDataSuccessExecution,'none');
 assert.equal(w.settings.saveDataErrorExecution,'none');
 assert.equal(w.connections['Has GitLab links'].main[1][0].node,'Save observation');
 const f=await syntheticHandoff();
 const iid=4,project=90382411,sha='a'.repeat(40);
 await f.link(iid);
 const poll={...(await f.targets()).body,initial:[],details:[],targets:[]};
 const prev={'Prepare observation':[{json:poll}]};
 function run(name,input){
  prev[name]=runInNewContext(`(function(){${node(name).parameters.jsCode}\n})()`,{
   $json:input[0].json,$input:{all:()=>input},$:n=>({all:()=>prev[n],first:()=>prev[n][0]}),
  });
  return prev[name];
 }
 const [plan]=run('Plan GitLab MR reads',prev['Prepare observation']);
 assert.equal(plan.json.url,'https://gitlab.com/api/v4/projects/90382411/merge_requests/4');
 const [ci]=run('Plan GitLab pipeline reads',[{json:{statusCode:200,body:{iid,project_id:project,source_project_id:project,target_project_id:project,
  target_branch:'main',state:'opened',draft:true,sha,description:`Pandora-Delivery: ${f.id}`}}}]);
 assert.equal(ci.json.url,plan.json.url+'/pipelines?per_page=20');
 const [result]=run('Join GitLab evidence',[{json:{statusCode:200,body:[{id:111,project_id:project,ref:'refs/merge-requests/4/head',sha,status:'success'}]}}]);
 assert.equal((await f.complete(result.json.gitlab,result.json.observedAt)).body.gitlabApplied,1);
 assert.equal((await f.context()).body.gitlabObservation.pipeline.id,111);
 execFileSync(process.execPath,['scripts/pipeline-workflow.mjs'],{env:{...env,PANDORA_GITLAB_READ_CREDENTIAL_ID:''}});
 const off=JSON.parse(await readFile(output,'utf8'));
 assert.equal(off.nodes.some(n=>n.name==='Read GitLab MRs'),false);
 const skip=off.nodes.find(n=>n.name==='Skip unconfigured GitLab');
 const [record]=runInNewContext(`(function(){${skip.parameters.jsCode}})()`,{$json:poll});
 assert.equal('gitlab' in record.json,false);
});
