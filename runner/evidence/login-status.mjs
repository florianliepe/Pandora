import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {strict as assert} from 'node:assert';
export const prod='https://victorious-flower-0f10a8303.6.azurestaticapps.net/';
export async function asset(file){
  if(!process.env.PANDORA_TARGET_URL)return readFile(join(process.env.PANDORA_TARGET_ROOT,'frontend',file),'utf8');
  assert.equal(process.env.PANDORA_TARGET_URL,prod+'build-info.json');
  const res=await fetch(prod+file,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  assert.equal(res.status,200);
  return res.text();
}
