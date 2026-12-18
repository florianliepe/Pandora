import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {emptyState} from '../server/store.mjs';
import {applyRequest} from '../server/n8n-runtime.mjs';

const token='only-used-by-the-in-memory-fixture';
const project='/projects/synthetic-project';
export async function syntheticHandoff(initial){
 let snapshot=initial||emptyState();
 const auth={sessions:[{hash:createHash('sha256').update(token).digest('hex'),expires:Date.now()+600000,userId:'synthetic-owner'}]};
 async function request(path,method,body,internalWorker=false){
  const r=await applyRequest({snapshot,auth,request:{token,path,method,body},config:{internalWorker}});
  snapshot=r.snapshot||snapshot;
  return r.response;
 }
 if(!initial){
  snapshot.users.push({id:'synthetic-owner',name:'Synthetic Owner',email:'qa@example.invalid'});
  snapshot.members.push({projectId:'synthetic-project',userId:'synthetic-owner',role:'owner'});
  snapshot.projects.push({id:'synthetic-project',name:'Synthetic GitLab handoff',pipelineConnection:{enabled:true,revision:1},
   pipelineEvidence:{observedAt:new Date().toISOString(),sources:[{repository:'florianliepe/meids-app',branch:'main',commit:'a'.repeat(40)}],errors:[]}});
  snapshot.issues.push({id:'synthetic-ticket',projectId:'synthetic-project',title:'Synthetic GitLab evidence',description:'No production data',version:1,evidenceRevision:1,status:'reported'});
  const r=await request(project+'/issues/synthetic-ticket/deliveries','POST',{repository:'florianliepe/meids-app',issueVersion:1,requestId:randomUUID()});
  assert.equal(r.status,201,JSON.stringify(r.body));
 }
 const id=snapshot.deliveries[0].id;
 const delivery=project+'/deliveries/'+id;
 return {id,request,get snapshot(){return snapshot;},
  link:(iid,version=1)=>request(delivery+'/gitlab','PUT',{iid,version}),
  targets:()=>request('/automation/pipelines/targets','POST',{},true),
  complete:(gitlab,observedAt)=>request('/automation/pipelines/complete','POST',{initial:[],details:[],targets:[],gitlab,observedAt},true),
  context:()=>request(delivery+'/context','GET'),
 };
}
