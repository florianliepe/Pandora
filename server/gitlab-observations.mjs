export const gitlabProject = Object.freeze({id:90382411,path:'meids-engineering/meids-app',base:'main'});
const githubApplication='florianliepe/meids-app';
const api=`https://gitlab.com/api/v4/projects/${gitlabProject.id}`;
const web=`https://gitlab.com/${gitlabProject.path}/-/`;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const statuses=new Set(['created','waiting_for_resource','preparing','pending','running','success','failed','canceled','skipped','manual','scheduled']);
export const canLinkGitLab=j=>j.repository===githubApplication&&j.baseBranch===gitlabProject.base&&j.executionMode==='manual_handoff';

function connected(s,j){
 return s.projects.some(p=>p.id===j.projectId&&!p.deletedAt&&p.pipelineConnection?.enabled&&p.pipelineConnection.revision===j.connectionRevision);
}
export function pendingGitLab(s,current){
 return (s.deliveries||[]).filter(j=>canLinkGitLab(j)&&j.state==='prepared'&&positive(j.gitlabLink?.iid)&&connected(s,j)&&current(s,j))
 .sort((a,b)=>(a.gitlabObservation?.observedAt||'').localeCompare(b.gitlabObservation?.observedAt||''))
 .slice(0,10).map(j=>({jobId:j.id,projectId:j.projectId,connectionRevision:j.connectionRevision,iid:j.gitlabLink.iid,revision:j.gitlabLink.revision}));
}
export function gitlabMergeRequestUrl(iid){
 if(!positive(iid)||iid>1000000000)throw Error('Invalid GitLab merge request IID');
 return `${api}/merge_requests/${iid}`;
}
function validMr(m,iid){
 return m?.iid===iid&&m.project_id===gitlabProject.id&&m.source_project_id===gitlabProject.id&&m.target_project_id===gitlabProject.id&&m.target_branch===gitlabProject.base&&
 ['opened','closed','merged','locked'].includes(m.state)&&sha(m.sha);
}
export function gitlabPipelinesUrl(iid){
 return `${gitlabMergeRequestUrl(iid)}/pipelines?per_page=20`;
}
export function normalizeGitLab(row){
 const {mr:i,pipelines:p,iid,jobId}=row;
 if(i?.status!==200||!validMr(i.body,iid))return {stale:true,error:'GitLab merge request unavailable or outside the approved project and base.'};
 const m=i.body;
 const linked=typeof m.description==='string'&&m.description.split(/\r?\n/).some(line=>line.trim()===`Pandora-Delivery: ${jobId}`);
 const observation={iid,headSha:m.sha,state:m.state,draft:m.draft===true,correlationVerified:linked,stale:false,url:`${web}merge_requests/${iid}`,pipeline:null};
 if(!linked)return {...observation,error:'Add the exact Pandora-Delivery marker to the merge request description.'};
 if(p?.status!==200||!Array.isArray(p.body))return {...observation,stale:true,error:'GitLab merge-request pipelines unavailable.'};
 const selected=p.body.slice(0,20).filter(r=>positive(r?.id)&&r.project_id===gitlabProject.id&&r.sha===m.sha&&r.ref===`refs/merge-requests/${iid}/head`&&statuses.has(r.status)).sort((a,b)=>b.id-a.id)[0];
 if(selected)observation.pipeline={id:selected.id,status:selected.status,sha:selected.sha,url:`${web}pipelines/${selected.id}`};
 return observation;
}

export function observeGitLab(s,rows,observedAt,current){
 let applied=0;
 for(const r of rows){
  if(!r||!positive(r.iid)||!positive(r.revision))continue;
  const j=(s.deliveries||[]).find(j=>j.id===r.jobId&&j.projectId===r.projectId&&j.connectionRevision===r.connectionRevision);
  if(!j||!canLinkGitLab(j)||j.state!=='prepared'||!connected(s,j)||!current(s,j)||j.gitlabLink?.iid!==r.iid||j.gitlabLink.revision!==r.revision||j.gitlabLink.requestedAt>observedAt||j.gitlabObservation?.observedAt>=observedAt)continue;
  j.gitlabObservation={...normalizeGitLab(r),observedAt};
  applied++;
 }
 return applied;
}
