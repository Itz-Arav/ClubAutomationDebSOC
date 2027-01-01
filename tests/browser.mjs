import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
export async function exercise({ origin, mail }) {
  const browser = await chromium.launch({ channel: 'msedge' }),
    errors = [];
  async function page(width) {
    const p = await browser.newPage({ viewport: { width, height: 875 } });
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  }
  try {
    const viewer = await page(390);
    await viewer.goto(origin);
    await viewer.getByText('No draw published yet').waitFor();
    const a = await page(1280);
    await a.goto(origin + '/admin');
    await a.fill('#name', 'Test Organiser');
    await a.fill('#email', 'organiser@example.org');
    await a.getByRole('button', { name: 'Request admin access' }).click();
    await a.waitForSelector('#pending');
    const phone = await page(360);
    const link = mail.at(-1).html.match(/href="([^"]+)"/)[1];
    await phone.goto(link);
    await phone.getByText('Check your inbox', { exact: true }).waitFor();
    assert.equal(phone.url(), origin + '/verify');
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const code = mail.at(-1).text.match(/code: (\d{6})/)[1];
    assert.ok(!(await phone.innerText('body')).includes(code));
    await a.fill('#code', code);
    await a.click('form button');
    await a.waitForSelector('#names');
    const click = async (act) => a.locator(`[data-act="${act}"]`).first().click();
    await click('edit');
    await a.fill('#title', 'Friday evening');
    await a.selectOption('#format', 'AP');
    await click('confirm');
    await a.fill('#names', 'Ria, Siya, Arjun, Sam, Ravi, Kai, Alia');
    await click('add');
    await a.selectOption('#role', 'chair');
    await a.fill('#names', 'Maya');
    await click('add');
    await click('generate');
    assert.equal(await a.locator('.team .person span:last-child').first().innerText(), 'Ria');
    await click('roster');
    await a.fill('#names', 'Extra');
    await click('add');
    const attendance = a.getByRole('checkbox', { name: 'Ria', exact: true });
    const memberRole = a.getByLabel('Role for Ria', { exact: true });
    await attendance.click();
    await memberRole.selectOption('chair');
    assert.deepEqual([await attendance.isChecked(), await memberRole.inputValue()], [false, 'chair']);
    await click('discard');
    assert.deepEqual([await attendance.isChecked(), await memberRole.inputValue()], [true, 'speaker']);
    assert.equal(await a.getByRole('checkbox', { name: 'Extra' }).count(), 0);
    await click('draw');
    await click('room');
    await a.fill('#room', 'Seminar Hall');
    await click('confirm');
    await click('motion');
    await a.fill('#motion', 'This House would prohibit unpaid internships.');
    await click('confirm');
    await click('save');
    await a.getByText('Draft saved', { exact: true }).first().waitFor();
    await a.reload();
    await a.getByText('Seminar Hall', { exact: false }).first().waitFor();
    assert.ok((await viewer.innerText('body')).includes('No draw published yet'));
    await click('publish');
    await click('confirm');
    await viewer.getByText('Seminar Hall').waitFor({ timeout: 17000 });
    assert.equal(await viewer.locator('.person button,button.person,[data-act=edit]').count(), 0);
    await viewer.setViewportSize({ width: 375, height: 830 });
    await click('hide');
    await click('confirm');
    await viewer.getByText('No draw published yet').waitFor({ timeout: 17000 });
    await click('roster');
    await a.fill('#names', 'Unsaved name');
    await click('logout');
    let attempts = 0;
    await a.route('**/api/logout', (route) => {
      attempts++;
      return route.fulfill({ status: 503, json: { error: 'Sign out failed.' } });
    });
    await a.locator('dialog form').evaluate((form) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await a.getByRole('dialog').getByText('Sign out failed.', { exact: true }).waitFor();
    assert.equal(attempts, 1);
    assert.equal(await a.inputValue('#names'), 'Unsaved name');
    await a.unroute('**/api/logout');
    await click('confirm');
    await a.waitForSelector('#name');
    assert.deepEqual(errors, []);
    console.log(
      'PASS Separate viewer, requester and mobile owner, OTP, save, reload, publish, unpublish, logout',
    );
  } finally {
    await browser.close();
  }
}
