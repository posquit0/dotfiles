// Open the packed scheduled-send example over localhost with playwright-cli, then run
// playwright-cli run-code --filename=lib/html-plan-reader.test.js
async page => {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const source = await (await page.request.get(page.url())).text();
  const revision = await page.locator('meta[name="html-plan-revision"]').getAttribute('content');
  let html = source
    .replace('<doc-ask id="retry"', '<doc-ask id="retry" data-if="limit=500"')
    .replace(/<doc-ask id="notify"[\s\S]*?<\/doc-ask>/, '<div data-if="limit=500">$&</div>');
  const url = page.url();
  const context = await page.context().browser().newContext();
  const reader = await context.newPage();
  const find = selector => reader.locator(selector);
  const response = async count => {
    await find('.nw-respond').click();
    check(await find('.nw-askrow').count() === count, 'Response lists the wrong number of decisions');
    const text = await find('.nw-sheet pre').textContent();
    await find('.nw-sheet header button').click();
    return text;
  };
  try {
    await reader.route(url, route => route.fulfill({ contentType: 'text/html', body: html }));
    await reader.goto(url);
    check(await find('.nw-toc.rail a.ask:not([hidden])').count() === 2, 'TOC must include collapsed questions only when applicable');
    await find('.nw-next').click();
    await find('.nw-next').click();
    check(await find('#keep').isVisible(), 'Next must skip both hidden questions');
    await find('#limit input[value="500"]').check();
    await find('.nw-next').click();
    await find('#retry input[value="no"]').check();
    await response(4);
    await find('#limit input[value="50"]').check();
    check(!(await response(2)).includes('`no`'), 'A hidden answer leaked into Markdown');
    await find('#limit input[value="500"]').check();
    check(await find('#retry input[value="no"]').isChecked(), 'Showing a question lost the selected answer');

    // Next opened only the path to the limit. Reopen its parent to expand every sketch.
    const firstClaim = find('doc-plan > doc-claim > .pl-row').first();
    await firstClaim.click();
    await firstClaim.click();
    const lines = find('doc-code td.ln[data-ln="1"]');
    for (const [i, text] of ['routes feedback', 'build feedback'].entries()) {
      await lines.nth(i).click();
      await find('.nw-pop textarea').fill(text);
      await find('.nw-pop .primary').click();
    }
    await reader.waitForFunction(() => Object.values(localStorage).some(value => value.includes('build feedback')));
    await reader.reload();
    const restored = await response(4);
    check(restored.includes('routes feedback') && restored.includes('build feedback'), 'Both first-line comments must survive reload');
    check(await find('#retry input[value="no"]').isChecked(), 'Same revision must restore the answer');

    html = html.replace(revision, 'new-revision');
    await reader.reload();
    check(await find('#limit input[value="50"]').isChecked(), 'New revision must use the original defaults');
    check(!(await response(2)).includes('build feedback'), 'New revision must not import old comments');
  } finally {
    await context.close();
  }
}
