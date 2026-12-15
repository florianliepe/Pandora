import test from 'node:test';
import assert from 'node:assert/strict';
import {asset} from './login-status.mjs';
test('Login status regression',async()=>{
  const tags=(await asset('index.html')).match(/<p\b[^>]*\bid=["']loginStateCopy["'][^>]*>/gi);
  assert.equal(tags?.length,1);
  assert.match(tags[0],/\srole=["']status["']/);
  assert.match(tags[0],/\saria-live=["']polite["']/);
});
