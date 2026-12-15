import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { validateTestSession } from './test-session.mjs';

const origin = 'https://victorious-flower-0f10a8303.6.azurestaticapps.net';
const account = 'intellectual.twin@eraneos.com';

export function checkScope(session, options) {
  const ids = session?.allowed_twin_ids;
  if (session?.status !== 'authenticated' || session.provider !== 'microsoft_entra_id'
      || session.user?.email?.toLowerCase() !== account
      || session.permissions?.can_access_admin_cockpit !== false
      || !Array.isArray(ids) || ids.length !== 1 || !ids[0]
      || ids[0] !== session.active_twin_id || options.length !== 1
      || options[0].value !== ids[0] || options[0].label !== 'Test Twin'
      || !options[0].selected) throw Error('Unexpected QA identity or twin scope');
}

export async function smoke(env) {
  const session = validateTestSession(env.MEIDS_E2E_SESSION_PRODUCTION,
    {targetOrigin: origin, principalId: env.MEIDS_E2E_PRINCIPAL_ID});
  const { chromium, expect } = await import('@playwright/test');
  const browser = await chromium.launch({env: Object.fromEntries(
    ['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE'].filter(k => process.env[k]).map(k => [k,process.env[k]])
  )});
  try {
    const context = await browser.newContext({storageState: session.storageState});
    const page = await context.newPage();
    const response = page.waitForResponse(r => r.url() === origin + '/api/session');
    const [auth] = await Promise.all([response, page.goto(origin)]);
    if (!auth.ok()) throw Error('QA login required');
    const identity = await auth.json();
    const enter = page.locator('#enterWorkspaceBtn');
    if (await enter.isVisible()) await enter.click();
    const choices = page.locator('#twinSelect option');
    await expect(choices).toHaveCount(1);
    async function send(question, expected, index) {
      if (new URL(page.url()).origin !== origin || Date.parse(session.expiresAt) <= Date.now()) throw Error('Invalid target or expired login');
      checkScope(identity, await choices.evaluateAll(nodes => nodes.map(({value,label,selected}) => ({value,label,selected}))));
      const replies = page.locator('.native-chat-message.assistant > p');
      await expect(replies).toHaveCount(index);
      await page.locator('#nativeActorChatInput').fill(question);
      await page.getByRole('button',{name:'Send message',exact:true}).click();
      await expect(replies.nth(index)).toHaveText(expected,{timeout:60000});
    }
    const code = 'QA-' + randomUUID().slice(0,8);
    await send('Synthetic test. The test code is ' + code + '. Reply only with OK.', 'OK', 0);
    await send('What was the test code in my first message? Reply only with the code.', code, 1);
  } finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await smoke(process.env); console.log('PD-1E9976 smoke passed'); }
  catch { console.error('PD-1E9976 smoke did not pass. Check session, scope and chat.'); process.exitCode = 1; }
}
