import test from 'node:test';
import assert from 'node:assert/strict';
import {assessEvidence} from '../assess-evidence.mjs';
test('only approved login status cases target the public production page',()=>{
 const item={id:'a',version:1,title:'[AUTO:MEIDS-LOGIN-STATUS-V1] login',reviewStatus:'approved'};
 const job={repository:'florianliepe/meids-app',baseBranch:'main',snapshot:{tests:[item]},deploymentPlan:{targets:['production_frontend']}};
 assert.equal(assessEvidence(job).ready,true);
 item.reviewStatus='draft';
 assert.equal(assessEvidence(job).ready,false);
 item.reviewStatus='approved';
 job.deploymentPlan.targets.push('production_backend');
 assert.equal(assessEvidence(job).ready,false);
});
