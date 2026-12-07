// Validate a dedicated QA session before a trusted browser harness may use it.
// This does not authenticate the user: the harness must still verify /.auth/me.
const tenant='213a6ca3-4808-4047-8aca-814d2cde4474';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validateTestSession(raw,{targetOrigin,principalId,now=Date.now()}={}){
 if(typeof raw!=='string'||raw.length>200000)throw Error('Missing or oversized dedicated QA session');
 let session;try{session=JSON.parse(raw);}catch{throw Error('Invalid dedicated QA session');}
 const reject=reason=>{throw Error('QA authentication blocked: '+reason);};
 if(!session||typeof session!=='object'||Array.isArray(session))reject('invalid session');
 let target;try{target=new URL(targetOrigin);}catch{reject('invalid target');}
 if(target.protocol!=='https:'||target.origin!==targetOrigin||target.username||target.password)reject('invalid target');
 if(!uuid.test(principalId||'')||session.schemaVersion!==1||session.tenantId!==tenant||session.principalId!==principalId||session.targetOrigin!==targetOrigin)reject('identity or target mismatch');
 const issued=Date.parse(session.issuedAt),expires=Date.parse(session.expiresAt);
 if(!Number.isFinite(issued)||!Number.isFinite(expires)||issued>now+30000||expires<=now+60000||expires<=issued||expires-issued>8*3600000)reject('expired or invalid session lifetime');
 const state=session.storageState;
 if(!state||!Array.isArray(state.cookies)||!state.cookies.length||!Array.isArray(state.origins))reject('browser state missing');
 for(const cookie of state.cookies){
  if(!cookie||typeof cookie.domain!=='string'||cookie.domain.replace(/^\./,'')!==target.hostname||cookie.secure!==true||typeof cookie.name!=='string'||typeof cookie.value!=='string'||!cookie.value||!Number.isFinite(cookie.expires)||(cookie.expires!==-1&&cookie.expires*1000<=now+60000))reject('invalid or out-of-scope cookie');
 }
 for(const entry of state.origins)if(!entry||entry.origin!==targetOrigin||!Array.isArray(entry.localStorage))reject('out-of-scope browser storage');
 return {principalId,tenantId:tenant,targetOrigin,expiresAt:session.expiresAt,storageState:state};
}
