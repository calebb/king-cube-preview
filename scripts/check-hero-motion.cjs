'use strict';
const assert = require('node:assert/strict');

/* Run from the existing browser harness: await checkHeroMotion(browser, baseURL).
   No service writes. Browser launch/deployment remains the caller's owner. */
module.exports = async function checkHeroMotion(browser, baseURL) {
  const reports = [];
  async function prepare(page, reduced, hiddenFixture) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.addInitScript(({ hiddenFixture }) => {
      const audit = window.__heroMotionAudit = { calls: [], hidden: !!hiddenFixture };
      if (hiddenFixture) Object.defineProperty(document, 'hidden', { configurable: true, get: () => audit.hidden });
      const original = Element.prototype.animate;
      Element.prototype.animate = function (frames, timing) {
        const animation = original.call(this, frames, timing);
        if (this.matches?.('[data-hero-photo]')) audit.calls.push({ node: this, animation, frames, timing });
        return animation;
      };
    }, { hiddenFixture });
    await page.goto(baseURL.replace(/#.*$/, '') + '#/');
    await page.locator('[data-hero-photo]').waitFor({ state: 'visible' });
    await page.waitForFunction(()=>!document.getElementById('kc-boot'));
    await page.evaluate(()=>document.fonts.ready);
  }
  async function snapshot(page) {
    return page.evaluate(() => {
      const image = document.querySelector('[data-hero-photo]'), audit = window.__heroMotionAudit;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(image).transform), frameNode=image.closest('[data-hero-photo-frame]'), frame=frameNode.getBoundingClientRect();
      const call = audit.calls[0];
      return { calls: audit.calls.length, sameNode: !call || call.node === image, time: call?.animation.currentTime ?? null,
        playState: call?.animation.playState || null, x: matrix.m41, y: matrix.m42, scale: matrix.a,
        opacity: getComputedStyle(image).opacity, layout:{width:frameNode.offsetWidth,height:frameNode.offsetHeight}, frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height } };
    });
  }
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await prepare(page, false, false);
      await page.waitForFunction(() => window.__heroMotionAudit.calls.length === 1);
      const first = await snapshot(page);
      const box = await page.locator('[data-hero-photo-frame]').boundingBox();
      for (let i = 0; i < 4; i++) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.move(0, 0);
      }
      await page.evaluate(() => window.scrollBy(0, 160));
      await page.waitForTimeout(80);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(850);
      const settled = await snapshot(page);
      assert.equal(settled.calls, 1, 'pointer/header updates must not restart entry');
      assert.equal(settled.x, 0); assert.equal(settled.y, 0);
      assert(Math.abs(settled.scale - 1.07) < .0001, 'original centered resting crop');
      assert.equal(settled.opacity, '1');
      assert.deepEqual(settled.layout,first.layout,'Photo motion must not change the frame layout');
      const add = page.locator('[data-screen-label="Home"] [data-catalog-bags] .kc-bag-step--plus').first();
      await add.click();
      await page.waitForTimeout(100);
      assert.equal((await snapshot(page)).calls, 1, 'bag updates must not restart hero');
      reports.push({ width, first, settled, pointerAndHeaderNoRestart: true, bagNoRestart: true });
    } finally { await page.close(); }
  }

  const paused = await browser.newPage({ viewport: { width: 390, height: 900 } });
  try {
    await prepare(paused, false, true);
    await paused.waitForFunction(() => window.__heroMotionAudit.calls.length === 1);
    const before = await snapshot(paused);
    await paused.waitForTimeout(120);
    const stillPaused = await snapshot(paused);
    assert.equal(stillPaused.playState, 'paused');
    assert(Math.abs(stillPaused.time-before.time)<1, 'paused timeline must not advance beyond sampling precision');
    await paused.evaluate(() => { window.__heroMotionAudit.hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    await paused.waitForTimeout(90);
    const resumed = await snapshot(paused);
    assert.equal(resumed.calls, 1);
    assert(resumed.time > stillPaused.time);
    await paused.emulateMedia({ reducedMotion: 'reduce' });
    await paused.waitForTimeout(90);
    const reducedDuring = await snapshot(paused);
    assert.equal(reducedDuring.scale, 1, 'existing reduced-motion static crop');
    assert.equal(reducedDuring.x, 0);
    assert.equal(await paused.locator('[data-hero-photo]').evaluate(el => el.getAnimations().length), 0);
    reports.push({ visibility: 'synthetic document.hidden fixture; not native background-tab proof', paused: before, resumed, reducedDuring });
  } finally { await paused.close(); }

  const reduced = await browser.newPage({ viewport: { width: 320, height: 900 } });
  try {
    await prepare(reduced, true, false);
    await reduced.waitForTimeout(100);
    const result = await snapshot(reduced);
    assert.equal(result.calls, 0, 'reduced motion must never start the entrance');
    assert.equal(result.scale, 1);
    reports.push({ reducedFromEntry: result });
  } finally { await reduced.close(); }
  return reports;
};
