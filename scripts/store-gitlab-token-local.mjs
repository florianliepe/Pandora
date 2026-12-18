import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';

// One-time loopback bridge between the browser clipboard and Windows DPAPI.
const nonce=randomBytes(24).toString('hex');
const path='/store/'+nonce;
let busy=false;
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><title>Pandora non-PROD credential</title>
<h1>Pandora non-PROD credential</h1><p>Only the approved project service account with read_api is accepted.</p>
<form method="post" action="${path}" autocomplete="off"><label>GitLab token <input name="token" type="password" required autocomplete="off"></label> <button type="submit">Verify and encrypt locally</button></form></html>`;
function reply(res,status,text){
 res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});
 res.end(text);
}
const server=http.createServer(async(req,res)=>{
 if(req.url!==path||req.headers.host!==`127.0.0.1:${server.address().port}`)return reply(res,404,'Not found');
 if(req.method==='GET')return reply(res,200,page);
 const sameOrigin=req.headers.origin===`http://127.0.0.1:${server.address().port}`;
 const sameOriginNavigation=(!req.headers.origin||req.headers.origin==='null')&&req.headers['sec-fetch-site']==='same-origin';
 if(req.method!=='POST'||(!sameOrigin&&!sameOriginNavigation)||!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return reply(res,403,'Request not allowed');
 if(busy)return reply(res,409,'A credential is already being verified');
 busy=true;
 try{
  const chunks=[];let total=0;
  for await(const chunk of req){total+=chunk.length;if(total>512)throw Error('Oversized form');chunks.push(chunk);}
  const token=new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('token')?.trim();
  if(!token||!/^glpat-[A-Za-z0-9_.-]+$/.test(token))throw Error('Wrong token format');
  const response=await fetch('https://gitlab.com/api/v4/personal_access_tokens/self',{headers:{'PRIVATE-TOKEN':token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Token verification HTTP '+response.status);
  const meta=await response.json();
  const identity=await fetch('https://gitlab.com/api/v4/user',{headers:{'PRIVATE-TOKEN':token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!identity.ok)throw Error('Token identity HTTP '+identity.status);
  const user=await identity.json();
  if(user.username!=='service_account_project_90382411_9fab7ecb318f09be1aa60c76db7ecbd1'||meta.user_id!==user.id||!meta.active||meta.expired||JSON.stringify(meta.scopes)!=='["read_api"]')throw Error('Unexpected account or scope');
  const powershell=spawnSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference='Stop'
    $root=Join-Path $env:LOCALAPPDATA 'Pandora/NonProd'
    $file=Join-Path $root 'gitlab-read-api.dpapi'
    if(Test-Path -LiteralPath $file){exit 2}
    $value=[Console]::In.ReadToEnd()
    $secret=ConvertTo-SecureString $value -AsPlainText -Force
    New-Item -ItemType Directory -Force -Path $root | Out-Null
    $encoded=ConvertFrom-SecureString $secret
    $stream=[IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
    try { $bytes=[Text.Encoding]::ASCII.GetBytes($encoded); $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
  `],{input:token,encoding:'utf8',windowsHide:true,timeout:15000});
  if(powershell.status!==0)throw Error('Credential storage failed or already exists');
  reply(res,200,'<h1>Verified and encrypted</h1><p>Close this tab. The credential was stored only in the isolated Windows DPAPI store.</p>');
  console.log('Verified project service account and read_api scope; encrypted local credential stored.');
  clearTimeout(timer);
  server.close();
 }catch(error){
  reply(res,400,'Credential verification or storage failed. No token was displayed.');
  const known=/^(Oversized form|Wrong token format|Token (verification|identity) HTTP [0-9]{3}|Unexpected account or scope|Credential storage failed or already exists)$/.test(error.message);
  console.log(known?error.message:'Credential verification or storage failed.');
  busy=false;
 }
});
server.requestTimeout=15000;
const timer=setTimeout(()=>{server.close();process.exitCode=2;console.log('Loopback bridge expired.');},180000);
server.listen(0,'127.0.0.1',()=>console.log('Open the one-time local credential form: http://127.0.0.1:'+server.address().port+path));
