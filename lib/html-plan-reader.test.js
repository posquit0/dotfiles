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

    const language = lang => find(`.nw-lang button[lang="${lang}"]`).click();
    const title = await reader.title();
    const quote = await find('.q-body').first().textContent();
    const code = await find('td.src').first().textContent();
    check(await find('html').getAttribute('lang') === 'en', 'English must be the default');
    await find('doc-claim[aux="shared"] > .pl-row').click();
    await find('#table .c-head button').first().click();
    const editor = find('#table textarea');
    const sql = await editor.inputValue() + '\n-- draft 검토';
    await editor.fill(sql);
    await language('ko');
    check(await reader.title() === '예약 발송 계획', 'The tab title must follow the language');
    check(await find('html').getAttribute('lang') === 'ko', 'The document language must change');
    check(await find('.nw-lang [lang=ko]').getAttribute('aria-pressed') === 'true', 'The switch must expose the current language');
    check((await find('.nw-toc.rail').textContent()).includes('사용자 한 명당'), 'Korean TOC is missing');
    check((await find('.cl-title').first().textContent()) === '발송 예약', 'Call title must follow the language');
    check((await find('doc-machine svg').textContent()).includes('예약됨'), 'State labels must follow the language');
    check(await find('.q-body').first().textContent() === quote && await find('td.src').first().textContent() === code, 'Source text changed');
    check(await editor.inputValue() === sql, 'The active editor lost its changes');
    const ko = await response(4);
    check(ko.includes('**500건** `500`') && ko.includes('build feedback') && ko.includes('draft 검토'), 'Korean response lost review data');
    await language('en');
    check(await reader.title() === title && await editor.inputValue() === sql, 'Switching back lost the title or draft');
    check((await response(4)).includes('**500** `500`'), 'English response lost the selected value');
    await language('ko');
    await reader.reload();
    check(await reader.title() === title && await find('#limit input[value="500"]').isChecked(), 'Reload must use English and retain feedback');

    html = html.replace(revision, 'new-revision');
    await reader.reload();
    check(await find('#limit input[value="50"]').isChecked(), 'New revision must use the original defaults');
    check(!(await response(2)).includes('build feedback'), 'New revision must not import old comments');
    html = html.replace('<h1 data-ko=', '<h1 data-legacy=');
    await reader.reload();
    check(await find('.nw-lang').count() === 0, 'Legacy pages must omit the switch');
    return 'Reader checks passed';
  } finally {
    await context.close();
  }
}
