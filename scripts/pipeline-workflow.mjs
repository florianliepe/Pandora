import {readFile,writeFile} from 'node:fs/promises';
import {rollup} from 'rollup';
const bundle=await rollup({input:'server/pipelines.mjs'});const {output}=await bundle.generate({format:'iife',name:'Pipelines'});await bundle.close();const core=output[0].code;
const gitlabCredential=process.env.PANDORA_GITLAB_READ_CREDENTIAL_ID;
if(gitlabCredential&&!/^[A-Za-z0-9_-]{1,80}$/.test(gitlabCredential))throw Error('Invalid GitLab credential ID');
const storeId=(process.env.PANDORA_PIPELINE_STORE_ID||await readFile('.local/quality-store-id','utf8')).trim(),nodes=[],connections={};
const node=(name,type,parameters,typeVersion=2,extra={})=>nodes.push({id:name.toLowerCase().replaceAll(' ','-'),name,type,parameters,typeVersion,position:[nodes.length%5*260,Math.floor(nodes.length/5)*240],...extra});
const code=(name,jsCode)=>node(name,'n8n-nodes-base.code',{jsCode});
const edge=(a,b)=>{connections[a]={main:[[{node:b,type:'main',index:0}]]};};
const call=(name,path,body)=>node(name,'n8n-nodes-base.executeWorkflow',{source:'database',workflowId:{__rl:true,mode:'id',value:storeId},workflowInputs:{mappingMode:'defineBelow',value:{path,method:'POST',...(body?{body}:{})},matchingColumns:[],schema:[],attemptToConvertTypes:false,convertFieldsToString:false},options:{waitForSubWorkflow:true}},1.2);
const http=name=>node(name,'n8n-nodes-base.httpRequest',{url:'={{ $json.url }}',authentication:'predefinedCredentialType',nodeCredentialType:'githubApi',sendHeaders:true,headerParameters:{parameters:[{name:'Accept',value:'application/vnd.github+json'},{name:'X-GitHub-Api-Version',value:'2022-11-28'}]},options:{timeout:15000,response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}},4.2,{credentials:{githubApi:{id:'3V46mglu7fpoPISX',name:'GitHub account'}},onError:'continueRegularOutput'});
node('Every five minutes','n8n-nodes-base.scheduleTrigger',{rule:{interval:[{field:'minutes',minutesInterval:5}]}},1.2);
node('Internal trigger','n8n-nodes-base.executeWorkflowTrigger',{inputSource:'passthrough'},1.1);
call('Get targets','/automation/pipelines/targets');
code('Initial requests',core+`\nif($json.status!==200)throw Error('Pipeline target store unavailable');if(!$json.body.targets.length)return [];return Pipelines.initialRequests().map(json=>({json}));`);
http('Read GitHub metadata');
code('Detail requests',core+`\nconst requests=$('Initial requests').all();if(requests.length!==$input.all().length)throw Error('GitHub response count mismatch');const initial=$input.all().map((x,i)=>({...requests[i].json,status:x.json.statusCode||0,body:x.json.body||{}}));const details=Pipelines.detailRequests(initial,$('Get targets').first().json.body.pulls||[]);return (details.length?details:[{kind:'empty',url:'https://api.github.com/repos/florianliepe/meids-app'}]).map(json=>({json:{...json,initial}}));`);
http('Read jobs and UAT');
code('Prepare observation',`const requests=$('Detail requests').all();if(requests.length!==$input.all().length)throw Error('GitHub response count mismatch');const details=$input.all().map((x,i)=>{const {initial,...r}=requests[i].json;return {...r,status:x.json.statusCode||0,body:x.json.body||{}};});return [{json:{...$('Get targets').first().json.body,initial:requests[0].json.initial,details}}];`);
call('Save observation','/automation/pipelines/complete','={{ $json }}');
code('Check save',`if($json.status!==200)throw Error('Pipeline observation was not saved; next scheduled poll will retry');return [{json:{applied:$json.body.applied}}];`);
for(const [a,b] of [['Every five minutes','Get targets'],['Internal trigger','Get targets'],['Get targets','Initial requests'],['Initial requests','Read GitHub metadata'],['Read GitHub metadata','Detail requests'],['Detail requests','Read jobs and UAT'],['Read jobs and UAT','Prepare observation'],['Save observation','Check save']])edge(a,b);
if(gitlabCredential){
 const gitlabBundle=await rollup({input:'server/gitlab-observations.mjs'});
 const built=await gitlabBundle.generate({format:'iife',name:'GitLabEvidence'});await gitlabBundle.close();
 const gitlabCore=built.output[0].code;
 const get=name=>node(name,'n8n-nodes-base.httpRequest',{
  method:'GET',url:'={{ $json.url }}',authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',
  options:{timeout:10000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}
 },4.2,{credentials:{httpHeaderAuth:{id:gitlabCredential,name:'Pandora GitLab read-only'}},onError:'continueRegularOutput'});
 node('Has GitLab links','n8n-nodes-base.if',{conditions:{options:{typeValidation:'strict',version:2},conditions:[{id:'gitlab-links',leftValue:'={{ ($json.gitlab || []).length > 0 }}',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'},options:{}},2.2);
 code('Plan GitLab MR reads',gitlabCore+`\nreturn $json.gitlab.map(target=>({json:{target,url:GitLabEvidence.gitlabMergeRequestUrl(target.iid)}}));`);
 get('Read GitLab MRs');
 code('Plan GitLab pipeline reads',gitlabCore+`\nconst plans=$('Plan GitLab MR reads').all();if(plans.length!==$input.all().length)throw Error('GitLab MR response count mismatch');return $input.all().map((x,i)=>({json:{target:plans[i].json.target,mr:{status:x.json.statusCode||0,body:x.json.body||null},url:GitLabEvidence.gitlabPipelinesUrl(plans[i].json.target.iid)}}));`);
 get('Read GitLab pipelines');
 code('Join GitLab evidence',`const plans=$('Plan GitLab pipeline reads').all();if(plans.length!==$input.all().length)throw Error('GitLab pipeline response count mismatch');const gitlab=$input.all().map((x,i)=>({...plans[i].json.target,mr:plans[i].json.mr,pipelines:{status:x.json.statusCode||0,body:x.json.body||null}}));return [{json:{...$('Prepare observation').first().json,gitlab}}];`);
 edge('Prepare observation','Has GitLab links');
 connections['Has GitLab links']={main:[[{node:'Plan GitLab MR reads',type:'main',index:0}],[{node:'Save observation',type:'main',index:0}]]};
 for(const [a,b] of [['Plan GitLab MR reads','Read GitLab MRs'],['Read GitLab MRs','Plan GitLab pipeline reads'],['Plan GitLab pipeline reads','Read GitLab pipelines'],['Read GitLab pipelines','Join GitLab evidence'],['Join GitLab evidence','Save observation']])edge(a,b);
}else{
 code('Skip unconfigured GitLab',`const {gitlab,...record}=$json;return [{json:record}];`);
 edge('Prepare observation','Skip unconfigured GitLab');edge('Skip unconfigured GitLab','Save observation');
}
const w={name:'Pandora | read repository pipeline evidence',nodes,connections,settings:{executionOrder:'v1',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,callerPolicy:'workflowsFromSameOwner',executionTimeout:240}};
await writeFile(process.env.PANDORA_PIPELINE_WORKFLOW_OUTPUT||'workflows/pipeline-reader.json',JSON.stringify(w,null,2)+'\n');
if(process.argv.includes('--deploy')){const headers={'X-N8N-API-KEY':process.env.N8N_API_KEY,'Content-Type':'application/json'};const req=async(path,method,body)=>{const r=await fetch(process.env.N8N_API_BASE_URL+'/api/v1'+path,{method,headers,body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('n8n '+r.status+' '+(await r.text()).slice(0,200));return r.json();};let id;try{id=(await readFile('.local/pipeline-reader-id','utf8')).trim();}catch{}const saved=await req('/workflows'+(id?'/'+id:''),id?'PUT':'POST',w);await writeFile('.local/pipeline-reader-id',saved.id);if(process.argv.includes('--activate'))await req('/workflows/'+saved.id+'/activate','POST',{});console.log(JSON.stringify({id:saved.id,active:process.argv.includes('--activate')}));}
