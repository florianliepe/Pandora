import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessEvidence} from '../runner/assess-evidence.mjs';
import {readFileSync} from 'node:fs';
test('resume only a correlated unchanged candidate before any merge attempt',()=>{
 const job={repository:'florianliepe/meids-app',baseBranch:'main',deploymentPlan:{targets:['production_frontend']},snapshot:{tests:[{id:'login',version:1,reviewStatus:'approved',title:'[AUTO:MEIDS-LOGIN-STATUS-V1] login'}]},publication:{state:'completed',headSha:'a'.repeat(40),pullNumber:131},pullRequest:{number:131},pullObservation:{correlationVerified:true,headSha:'a'.repeat(40)}};
 assert.equal(assessEvidence(job).ready,true);
 const mergeSha='c'.repeat(40);
 const verified={...job,executionPhase:'verification',mergeAttempt:{state:'completed',headSha:job.publication.headSha,pullNumber:131,mergeSha},pullObservation:{...job.pullObservation,merged:true,mergeSha},verificationBasis:{targets:[{targetId:'production_frontend',verified:true,commit:mergeSha}]}};
 assert.equal(assessEvidence(verified,'post_deployment').ready,true);
 assert.equal(assessEvidence(verified,'candidate').ready,false);
 assert.equal(assessEvidence(verified).ready,false);
 verified.verificationBasis.targets[0].commit='d'.repeat(40);
 assert.equal(assessEvidence(verified,'post_deployment').ready,false);
 assert.equal(assessEvidence({...job,mergeAttempt:{state:'submitted'}}).ready,false);
 assert.equal(assessEvidence({...job,pullObservation:{...job.pullObservation,headSha:'b'.repeat(40)}}).ready,false);
});
test('KG010 stays needs_input even when local contract cases have automation markers',()=>{
 const result=assessEvidence({repository:'florianliepe/meids-app',baseBranch:'main',issueId:'da380680-c1e3-414d-a4b9-0aa3fdf58912',snapshot:{tests:[{id:'iso01',version:1,reviewStatus:'approved',title:'[AUTO:MEIDS-GRAPH-RELATION-CONTRACT-V1] isolation'}]}});
 assert.equal(result.ready,false);assert.match(result.reason,/KG-010 requires two real principals/);
});
test('a local graph contract cannot stand in for complete hosted verification',()=>{
 const result=assessEvidence({repository:'florianliepe/meids-app',baseBranch:'main',issueId:'graph',deploymentPlan:{targets:['sandbox_frontend']},snapshot:{tests:[{id:'graph',version:1,reviewStatus:'approved',title:'[AUTO:MEIDS-GRAPH-RELATION-CONTRACT-V1] graph'}]}});
 assert.equal(result.ready,false);assert.match(result.reason,/Hosted post-deployment evidence is unsupported/);
 const yaml=readFileSync(new URL('../runner/pandora-issue-runner.yml',import.meta.url),'utf8');
 assert.ok(yaml.indexOf('assess-evidence.mjs')<yaml.indexOf('Check out pinned application base'));
 assert.match(yaml,/Implement bounded candidate\r?\n\s+if:.*steps.evidence.outputs.ready/);
 assert.match(yaml,/Request constrained trusted publication\r?\n\s+if:.*steps.evidence.outputs.ready/);
});
