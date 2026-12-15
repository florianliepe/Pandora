import test from 'node:test';
import assert from 'node:assert/strict';
import {asset} from './login-status.mjs';
test('Login status integration',async()=>{
  const [html,js]=await Promise.all(['index.html','app.js'].map(asset));
  assert.match(html,/id="loginPanel"[^>]*>[\s\S]*?id="loginStateCopy"[\s\S]*?id="loginMicrosoftBtn"/);
  assert.match(js,/#loginStateCopy[\s\S]{1,120}stateCopy.textContent\s*=[\s\S]{1,250}Signed in as/);
});
