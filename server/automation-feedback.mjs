import {id,now,audit,notify,fail} from './domain.mjs';

// Invoked only after the worker has checked its live capability and evidence gates.
export function automationFeedback(s,j,event,outcome,summary){
 const issue=s.issues.find(i=>i.id===j.issueId&&i.projectId===j.projectId&&!i.deletedAt);
 if(!issue||!event)return;
 const before=structuredClone(issue),project=s.projects.find(p=>p.id===j.projectId);
 issue.automationResult={eventId:event.id,jobId:j.id,state:outcome,summary,at:now()};
 if(outcome==='ready_for_verification'){
  if(project?.issueAutomation?.closurePolicy==='after_verified_delivery'){
   if(j.snapshot.tests.some(t=>t.reviewStatus!=='approved'))fail(409,'Automatic closure requires approved acceptance cases');
   if(j.mergeAttempt?.state!=='completed')fail(409,'Automatic closure requires a confirmed runner merge');
   j.state='accepted';j.acceptance={decision:'accept',mode:'automatic',userId:'codex-runner',at:now(),round:j.verificationBasis.round,notes:'Approved acceptance cases passed on the verified delivered revision.'};
   issue.status='closed';issue.implementationStatus='deployed';issue.testStatus='passed';
   event.reason='Verified delivery and approved acceptance tests complete; issue closed';
   // Preserve versioned execution results in the aggregate test view as well as the handoff.
   for(const r of j.testReports.filter(r=>r.phase==='post_deployment'&&r.verificationRound===j.verificationBasis.round))for(const t of r.tests){
    const key=j.id+':'+r.reportId+':'+t.caseId;
    if(s.runs.some(run=>run.automationEvidenceKey===key))continue;
    const c=j.snapshot.tests.find(c=>c.id===t.caseId&&c.version===t.caseVersion);
    s.runs.push({id:id(),projectId:j.projectId,issueId:issue.id,caseId:t.caseId,caseSnapshot:structuredClone(c),result:t.result,actual:r.summary||summary,environment:r.environment,build:r.commit,notes:'Authenticated delivery evidence: '+r.reportId,createdBy:'codex-runner',createdAt:now(),updatedAt:now(),version:1,automationEvidenceKey:key,issueEvidenceRevision:j.evidenceRevision});
   }
  }else{issue.status='ready_for_test';issue.implementationStatus='deployed';}
 }
 issue.version=(issue.version||0)+1;issue.updatedAt=now();
 audit(s,j.projectId,'codex-runner','issues.automation_updated',issue.id,before,issue);
 notify(s,issue,'codex-runner',issue.status==='closed'?'closed':'fix_'+outcome);
}
