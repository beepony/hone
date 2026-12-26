const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, net } = require('electron');

const DIST_DIR = path.resolve(__dirname, '../../dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath);
      const filePath = path.join(DIST_DIR, safePath);
      if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

async function waitForSelector(win, selector, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = await win.webContents.executeJavaScript(
      `Boolean(document.querySelector(${JSON.stringify(selector)}))`
    );
    if (found) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Timed out waiting for selector: ${selector}`);
}

async function createControlledWindow(url, width, height) {
  const win = new BrowserWindow({
    width,
    height,
    enableLargerThanScreen: true,
    show: false,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: false,
    },
  });
  win.setContentSize(width, height);
  await win.loadURL(url);
  return win;
}

async function runDashboardLayoutAndFeatureChecks(baseUrl, width, height) {
  const win = await createControlledWindow(baseUrl, width, height);
  try {
    // Wait for initial sample polish to render
    await waitForSelector(win, '[data-testid="polish-result-stage"]');

    // 0. Verify initial static sample preset displays all 4 tones instantaneously (zero live polish)
    const staticPresetCheck = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      const toneBar = document.querySelector('[data-testid="polish-tone-bar"]');
      const findToneBtn = (label) =>
        Array.from(toneBar.querySelectorAll('button')).find((b) =>
          b.textContent.includes(label)
        );
      const readStage = () =>
        document.querySelector('[data-testid="polish-result-stage"]')?.textContent || '';

      const naturalText = readStage();
      findToneBtn('Polite').click();
      await flush();
      const politeText = readStage();
      findToneBtn('Formal').click();
      await flush();
      const formalText = readStage();
      findToneBtn('Concise').click();
      await flush();
      const conciseText = readStage();
      findToneBtn('Natural').click();
      await flush();
      return { naturalText, politeText, formalText, conciseText };
    })()`);
    assert.ok(staticPresetCheck.naturalText.includes('chasing'), `[${width}x${height}] Static Natural preset missing`);
    assert.ok(staticPresetCheck.politeText.includes('wondering'), `[${width}x${height}] Static Polite preset missing`);
    assert.ok(staticPresetCheck.formalText.includes('reflect on'), `[${width}x${height}] Static Formal preset missing`);
    assert.ok(staticPresetCheck.conciseText.includes('tomorrow'), `[${width}x${height}] Static Concise preset missing`);

    // 1. Verify mode segmented control visual left-to-right order
    const modeCheck = await win.webContents.executeJavaScript(`(() => {
      const bar = document.querySelector('[data-testid="mode-segmented-control"]');
      const buttons = Array.from(bar.querySelectorAll('button'));
      return buttons.map((btn) => ({
        label: btn.textContent.trim(),
        left: btn.getBoundingClientRect().left,
      }));
    })()`);
    assert.deepEqual(
      modeCheck.map((item) => item.label),
      ['润色', '翻译', '快回', '总结'],
      `[${width}x${height}] Mode bar order mismatch`
    );
    for (let index = 0; index < modeCheck.length - 1; index += 1) {
      assert.ok(
        modeCheck[index].left < modeCheck[index + 1].left,
        `[${width}x${height}] Mode buttons must be ordered left-to-right`
      );
    }

    // 2. Verify header non-overlap (brand, center nav, right controls)
    const headerCheck = await win.webContents.executeJavaScript(`(() => {
      const nav = document.querySelector('header nav');
      const header = document.querySelector('header');
      const grid = header.firstElementChild;
      const children = Array.from(grid.children);
      const rects = children.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return { navFound: Boolean(nav), rects };
    })()`);
    assert.ok(headerCheck.navFound, `[${width}x${height}] Header nav missing`);
    assert.ok(
      headerCheck.rects[0].right <= headerCheck.rects[1].left + 1,
      `[${width}x${height}] Brand overlaps center nav`
    );
    assert.ok(
      headerCheck.rects[1].right <= headerCheck.rects[2].left + 1,
      `[${width}x${height}] Center nav overlaps right controls`
    );

    // 3. Verify draft isolation before clicking 润色
    const marker = `UNSUBMITTED_E2E_TEXT_${width}x${height}`;
    const draftIsolation = await win.webContents.executeJavaScript(`(async () => {
      const textarea = document.querySelector('#hone-draft-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      const marker = ${JSON.stringify(marker)};
      setter.call(textarea, marker);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 80));
      const stage = document.querySelector('[data-testid="polish-result-stage"]');
      return {
        textareaValue: textarea.value,
        stageText: stage ? stage.textContent : '',
        containsMarker: stage ? stage.textContent.includes(marker) : false,
      };
    })()`);
    assert.equal(draftIsolation.textareaValue, marker);
    assert.equal(
      draftIsolation.containsMarker,
      false,
      `[${width}x${height}] Unsubmitted draft text leaked into 4-tone result stage`
    );

    // 4. Verify zero layout jump on draft box & 4-tone bar before / during / after clicking 润色
    const layoutMetrics = await win.webContents.executeJavaScript(`(async () => {
      const draftCard = document.querySelector('[data-testid="draft-input-card"]');
      const toneBarBefore = document.querySelector('[data-testid="polish-tone-bar"]');
      const beforeDraftRect = draftCard.getBoundingClientRect();
      const beforeToneRect = toneBarBefore.getBoundingClientRect();

      const polishBtn = Array.from(draftCard.querySelectorAll('button')).find(
        (btn) => btn.textContent.trim() === '润色'
      );
      polishBtn.click();

      // Sample layout immediately while loading/streaming is active
      await new Promise((r) => setTimeout(r, 35));
      const duringDraftRect = draftCard.getBoundingClientRect();
      const toneBarDuring = document.querySelector('[data-testid="polish-tone-bar"]');
      const duringToneRect = toneBarDuring ? toneBarDuring.getBoundingClientRect() : null;

      // Wait for polish completion
      const start = Date.now();
      while (Date.now() - start < 5000) {
        const stage = document.querySelector('[data-testid="polish-result-stage"]');
        if (stage) break;
        await new Promise((r) => setTimeout(r, 30));
      }
      const afterDraftRect = draftCard.getBoundingClientRect();
      const toneBarAfter = document.querySelector('[data-testid="polish-tone-bar"]');
      const afterToneRect = toneBarAfter.getBoundingClientRect();

      return {
        beforeDraftHeight: Math.round(beforeDraftRect.height * 10) / 10,
        duringDraftHeight: Math.round(duringDraftRect.height * 10) / 10,
        afterDraftHeight: Math.round(afterDraftRect.height * 10) / 10,
        beforeToneTop: Math.round(beforeToneRect.top * 10) / 10,
        duringToneTop: duringToneRect ? Math.round(duringToneRect.top * 10) / 10 : null,
        afterToneTop: Math.round(afterToneRect.top * 10) / 10,
      };
    })()`);

    assert.notEqual(
      layoutMetrics.duringToneTop,
      null,
      `[${width}x${height}] 4-tone bar disappeared during loading`
    );
    assert.ok(
      Math.abs(layoutMetrics.duringDraftHeight - layoutMetrics.beforeDraftHeight) <= 0.5,
      `[${width}x${height}] Draft box height jumped during polish: before=${layoutMetrics.beforeDraftHeight}, during=${layoutMetrics.duringDraftHeight}`
    );
    assert.ok(
      Math.abs(layoutMetrics.afterDraftHeight - layoutMetrics.beforeDraftHeight) <= 0.5,
      `[${width}x${height}] Draft box height changed after polish: before=${layoutMetrics.beforeDraftHeight}, after=${layoutMetrics.afterDraftHeight}`
    );
    assert.ok(
      Math.abs(layoutMetrics.duringToneTop - layoutMetrics.beforeToneTop) <= 0.5,
      `[${width}x${height}] 4-tone bar shifted downward during polish: before=${layoutMetrics.beforeToneTop}, during=${layoutMetrics.duringToneTop}`
    );
    assert.ok(
      Math.abs(layoutMetrics.afterToneTop - layoutMetrics.beforeToneTop) <= 0.5,
      `[${width}x${height}] 4-tone bar shifted after polish: before=${layoutMetrics.beforeToneTop}, after=${layoutMetrics.afterToneTop}`
    );

    console.log(
      `[PASS] Dashboard ${width}x${height}: draftHeight=${layoutMetrics.beforeDraftHeight}px (delta 0px), toneBarTop=${layoutMetrics.beforeToneTop}px (delta 0px), modes=${modeCheck
        .map((m) => m.label)
        .join(' → ')}`
    );

    // 5. Verify saving to corpus before explanation, then generating explanation and updating in-place
    const corpusSyncResult = await win.webContents.executeJavaScript(`(async () => {
      const waitFor = async (predicate, timeout = 5000) => {
        const start = Date.now();
        while (Date.now() - start < timeout) {
          const val = predicate();
          if (val) return val;
          await new Promise((r) => setTimeout(r, 30));
        }
        throw new Error('Timed out waiting for condition');
      };
      const findBtn = (label) =>
        Array.from(document.querySelectorAll('button')).find(
          (btn) => btn.textContent && btn.textContent.trim() === label
        );

      // Save polished result before opening explanation
      const saveBtn = await waitFor(() => findBtn('加入语料库'));
      saveBtn.click();
      await waitFor(() => findBtn('已入语料库'));

      // Generate explanation & verify button switches to "连同解析更新"
      const explainBtn = await waitFor(() => findBtn('润色分析和解释'));
      explainBtn.click();
      const updateBtn = await waitFor(() => findBtn('连同解析更新'));
      const updateBtnLabel = updateBtn.textContent.trim();
      updateBtn.click();
      await waitFor(() => findBtn('已入语料库'));

      // Switch to 语料库 and verify single updated entry has expandable explanation
      const historyTab = await waitFor(() => findBtn('语料库'));
      historyTab.click();
      const historyContainer = await waitFor(() =>
        document.querySelector('[data-testid="dashboard-history-container"]')
      );
      await new Promise((r) => setTimeout(r, 80));
      const matchingCards = Array.from(
        historyContainer.querySelectorAll('[data-testid="history-record-card"]')
      ).filter(
        (el) => el.textContent && el.textContent.includes(${JSON.stringify(marker)})
      );
      const firstCard = matchingCards[0];
      const expandBtn = firstCard
        ? Array.from(firstCard.querySelectorAll('button')).find(
            (btn) => btn.textContent && btn.textContent.trim() === '查看详细解析'
          )
        : null;

      return {
        updateBtnLabel,
        hasExpandExplainBtn: Boolean(expandBtn),
        matchingCardCount: matchingCards.length,
      };
    })()`);

    assert.equal(
      corpusSyncResult.updateBtnLabel,
      '连同解析更新',
      `[${width}x${height}] Expected update button label "连同解析更新", got ${corpusSyncResult.updateBtnLabel}`
    );
    assert.equal(
      corpusSyncResult.matchingCardCount,
      1,
      `[${width}x${height}] Expected exactly 1 corpus card after updating with explanation, got ${corpusSyncResult.matchingCardCount}`
    );
    assert.equal(
      corpusSyncResult.hasExpandExplainBtn,
      true,
      `[${width}x${height}] Updated corpus record should show "查看详细解析" button`
    );
  } finally {
    win.destroy();
  }
}

async function runSettingsProvidersLayoutChecks(baseUrl, width, height) {
  const win = await createControlledWindow(baseUrl, width, height);
  try {
    await waitForSelector(win, '[data-testid="polish-result-stage"]');

    // Open Settings tab via header button
    await win.webContents.executeJavaScript(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.getAttribute('title') === '模型与设置'
      );
      if (!btn) throw new Error('Settings button not found');
      btn.click();
    })()`);
    await waitForSelector(win, '[data-testid="provider-list-column"]');
    await waitForSelector(win, '[data-testid="provider-editor-card"]');
    await waitForSelector(win, '[data-testid="task-routing-list"]');

    const metrics = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      await flush();
      const listCol = document.querySelector('[data-testid="provider-list-column"]');
      const listScroll = document.querySelector('[data-testid="provider-list-scroll"]');
      const editorCard = document.querySelector('[data-testid="provider-editor-card"]');
      const listRect = listCol.getBoundingClientRect();
      const editorRect = editorCard.getBoundingClientRect();
      const providerNames = Array.from(listScroll.querySelectorAll('button')).map((b) =>
        b.textContent.trim()
      );

      // Switch first task route to SiliconFlow (long provider + model name) and check alignment
      const firstProviderSelect = document.querySelector('select[aria-label="实时润色提供商"]');
      firstProviderSelect.value = 'siliconflow';
      firstProviderSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await flush();
      await flush();

      const rows = Array.from(document.querySelectorAll('[data-testid^="task-route-row-"]'));
      const selectRects = rows.map((row) => {
        const selects = Array.from(row.querySelectorAll('select'));
        return selects.map((s) => {
          const r = s.getBoundingClientRect();
          return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) };
        });
      });

      const sectionHeadings = Array.from(
        document.querySelectorAll('[data-testid="settings-section-heading"]')
      ).map((el) => ({
        text: el.textContent.trim(),
        fontSize: parseFloat(getComputedStyle(el).fontSize),
        fontWeight: parseInt(getComputedStyle(el).fontWeight, 10),
      }));
      const apiKeyPrivacyInEditor = Boolean(
        editorCard.querySelector('[data-testid="settings-apikey-privacy-note"]')
      );
      const workContextCard = document.querySelector('[data-testid="settings-work-context-card"]');
      const corpusPrivacyInWorkContext = Boolean(
        workContextCard && workContextCard.querySelector('[data-testid="settings-corpus-privacy-note"]')
      );
      const hasPrioritySection = Boolean(
        document.querySelector('[data-testid="provider-priority-section"]')
      );
      const settingsDialogText =
        document.querySelector('[data-testid="settings-dialog"]')?.textContent || '';

      return {
        providerCount: providerNames.length,
        hasSiliconFlow: providerNames.some((n) => n.includes('硅基流动')),
        hasVolcengine: providerNames.some((n) => n.includes('火山引擎')),
        hasDashScope: providerNames.some((n) => n.includes('阿里云百炼')),
        hasZhipu: providerNames.some((n) => n.includes('智谱 BigModel')),
        listTop: Math.round(listRect.top),
        editorTop: Math.round(editorRect.top),
        listHeight: Math.round(listRect.height),
        editorHeight: Math.round(editorRect.height),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        selectRects,
        sectionHeadings,
        apiKeyPrivacyInEditor,
        corpusPrivacyInWorkContext,
        hasPrioritySection,
        hasLegacyGlossaryText:
          settingsDialogText.includes('IT/运维术语保护表') ||
          settingsDialogText.includes('P1 Incident') ||
          settingsDialogText.includes('Rollback') ||
          settingsDialogText.includes('Store Ops'),
      };
    })()`);

    assert.ok(metrics.providerCount >= 12, `Expected >= 12 built-in providers, got ${metrics.providerCount}`);
    assert.ok(metrics.hasSiliconFlow, 'Missing SiliconFlow in Settings provider list');
    assert.ok(metrics.hasVolcengine, 'Missing Volcengine in Settings provider list');
    assert.ok(metrics.hasDashScope, 'Missing DashScope in Settings provider list');
    assert.ok(metrics.hasZhipu, 'Missing Zhipu BigModel in Settings provider list');
    assert.ok(!metrics.horizontalOverflow, `Unexpected horizontal overflow at ${width}x${height}`);
    assert.ok(
      Math.abs(metrics.listTop - metrics.editorTop) <= 2,
      `Provider list top (${metrics.listTop}) and editor top (${metrics.editorTop}) misaligned`
    );
    assert.ok(
      Math.abs(metrics.listHeight - metrics.editorHeight) <= 2,
      `Provider list height (${metrics.listHeight}) and editor height (${metrics.editorHeight}) misaligned`
    );

    // Verify all 4 task-routing rows have identical select widths and right edges
    const baseRow = metrics.selectRects[0];
    assert.equal(baseRow.length, 2, 'Each task route row should have 2 selects');
    for (let i = 1; i < metrics.selectRects.length; i += 1) {
      const row = metrics.selectRects[i];
      assert.ok(
        Math.abs(row[0].width - baseRow[0].width) <= 1 &&
          Math.abs(row[1].width - baseRow[1].width) <= 1 &&
          Math.abs(row[1].right - baseRow[1].right) <= 1,
        `Task route row ${i} dropdowns misaligned: ${JSON.stringify(row)} vs ${JSON.stringify(baseRow)}`
      );
    }

    // Verify unified 15px/600 typography across all 5 Settings section headings
    assert.equal(
      metrics.sectionHeadings.length,
      5,
      `Expected 5 settings section headings, got ${metrics.sectionHeadings.length}`
    );
    for (const heading of metrics.sectionHeadings) {
      assert.ok(
        Math.abs(heading.fontSize - 15) <= 0.5 && heading.fontWeight >= 600,
        `Settings section heading "${heading.text}" typography mismatch: ${heading.fontSize}px / ${heading.fontWeight}`
      );
    }
    assert.equal(metrics.apiKeyPrivacyInEditor, true, 'API key privacy note missing from provider editor');
    assert.equal(
      metrics.corpusPrivacyInWorkContext,
      true,
      'Corpus privacy note missing from work context card'
    );
    assert.equal(
      metrics.hasPrioritySection,
      true,
      'Provider fallback priority section missing from Task Model Routing card'
    );
    assert.equal(
      metrics.hasLegacyGlossaryText,
      false,
      'Legacy IT/Ops glossary text should not appear in Settings'
    );

    console.log(
      `[PASS] Settings ${width}x${height}: providers=${metrics.providerCount}, list/editor=${metrics.listHeight}px/${metrics.editorHeight}px, routeDropdownsAligned=true, headingsUnified=true`
    );
  } finally {
    win.destroy();
  }
}

async function runPopoverCapsuleChecks(baseUrl) {
  const win = await createControlledWindow(`${baseUrl}?view=popover`, 484, 298);
  try {
    await waitForSelector(win, 'button');
    const capsuleLabels = await win.webContents.executeJavaScript(`(() => {
      return Array.from(document.querySelectorAll('button'))
        .map((btn) => ({ label: btn.textContent.trim(), left: btn.getBoundingClientRect().left }))
        .filter((item) => Boolean(item.label));
    })()`);
    assert.deepEqual(
      capsuleLabels.map((item) => item.label),
      ['润色', '翻译', '快回', '总结'],
      'Popover CapsuleBar mode order mismatch'
    );
    for (let index = 0; index < capsuleLabels.length - 1; index += 1) {
      assert.ok(
        capsuleLabels[index].left < capsuleLabels[index + 1].left,
        'CapsuleBar buttons must be ordered left-to-right'
      );
    }
    const capsuleOverflow = await win.webContents.executeJavaScript(
      `document.documentElement.scrollWidth > window.innerWidth + 2`
    );
    assert.equal(capsuleOverflow, false, 'Popover CapsuleBar has horizontal overflow at 484x298');
    console.log(
      `[PASS] Popover CapsuleBar: modes=${capsuleLabels.map((m) => m.label).join(' → ')}`
    );
  } finally {
    win.destroy();
  }
}

async function runI18nAndThemeChecks(baseUrl, width, height) {
  const win = await createControlledWindow(baseUrl, width, height);
  try {
    await waitForSelector(win, '[data-testid="language-switcher"]');
    await waitForSelector(win, '[data-testid="theme-switcher"]');

    const expectedModesByLocale = {
      'zh-CN': ['润色', '翻译', '快回', '总结'],
      en: ['Polish', 'Translate', 'Reply', 'Summary'],
      ja: ['推敲', '翻訳', '返信', '要約'],
      ko: ['다듬기', '번역', '답장', '요약'],
    };

    for (const locale of ['en', 'ja', 'ko', 'zh-CN']) {
      const check = await win.webContents.executeJavaScript(`(async () => {
        const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
        document.querySelector('[data-testid="language-switcher"]').click();
        await flush();
        const opt = document.querySelector('[data-testid="language-option-${locale}"]');
        if (!opt) throw new Error('Language option ${locale} not found');
        opt.click();
        await new Promise((r) => setTimeout(r, 40));
        await flush();

        const header = document.querySelector('header');
        const children = Array.from(header.firstElementChild.children);
        const rects = children.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right };
        });
        const modeButtons = Array.from(
          document.querySelectorAll('[data-testid="mode-segmented-control"] button')
        ).map((b) => ({ label: b.textContent.trim(), left: b.getBoundingClientRect().left }));

        return {
          lang: document.documentElement.lang,
          rects,
          modeButtons,
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        };
      })()`);

      assert.equal(check.lang, locale, `[${width}x${height}] document.lang mismatch for ${locale}`);
      assert.equal(
        check.horizontalOverflow,
        false,
        `[${width}x${height}] Horizontal overflow detected in locale ${locale}`
      );
      assert.ok(
        check.rects[0].right <= check.rects[1].left + 1,
        `[${width}x${height}] Brand overlaps nav in locale ${locale}`
      );
      assert.ok(
        check.rects[1].right <= check.rects[2].left + 1,
        `[${width}x${height}] Nav overlaps right controls in locale ${locale}`
      );
      assert.deepEqual(
        check.modeButtons.map((b) => b.label),
        expectedModesByLocale[locale],
        `[${width}x${height}] Localized mode labels mismatch for ${locale}`
      );
    }

    // Verify Review view generates & dynamically re-localizes demo report in English & Korean without stray Chinese
    const reviewI18nCheck = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      document.querySelector('[data-testid="language-switcher"]').click();
      await flush();
      document.querySelector('[data-testid="language-option-en"]').click();
      await new Promise((r) => setTimeout(r, 40));
      await flush();

      const navBtns = Array.from(document.querySelectorAll('header nav button'));
      const reviewBtn = navBtns.find((b) => b.textContent.trim() === 'Review');
      if (!reviewBtn) throw new Error('Review nav button not found in English');
      reviewBtn.click();
      await new Promise((r) => setTimeout(r, 50));

      const genBtn = Array.from(document.querySelectorAll('main button')).find((b) =>
        b.textContent.includes('Generate Review Report')
      );
      if (!genBtn) throw new Error('Generate Review Report button not found');
      genBtn.click();
      const started = Date.now();
      while (Date.now() - started < 3000) {
        const txt = document.querySelector('main')?.textContent || '';
        if (txt.includes('Quick follow-up in chat')) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await flush();
      const enText = document.querySelector('main')?.textContent || '';

      // Switch to Korean and verify report content re-localizes immediately
      document.querySelector('[data-testid="language-switcher"]').click();
      await flush();
      document.querySelector('[data-testid="language-option-ko"]').click();
      await new Promise((r) => setTimeout(r, 60));
      await flush();
      const koText = document.querySelector('main')?.textContent || '';

      // Switch back to Studio + zh-CN for subsequent theme checks
      document.querySelector('[data-testid="language-switcher"]').click();
      await flush();
      document.querySelector('[data-testid="language-option-zh-CN"]').click();
      await new Promise((r) => setTimeout(r, 40));
      const studioBtn = Array.from(document.querySelectorAll('header nav button')).find(
        (b) => b.textContent.trim() === '工作台'
      );
      if (studioBtn) studioBtn.click();
      await new Promise((r) => setTimeout(r, 40));
      await flush();

      return {
        enHasScenario: enText.includes('Quick follow-up in chat'),
        enHasHanzi: /[\\u4E00-\\u9FFF]/.test(enText),
        koHasScenario: koText.includes('메신저 확인 요청'),
        koHasHanzi: /[\\u4E00-\\u9FFF]/.test(koText),
      };
    })()`);
    assert.equal(reviewI18nCheck.enHasScenario, true, `[${width}x${height}] Review English phrasebook scenario missing`);
    assert.equal(reviewI18nCheck.enHasHanzi, false, `[${width}x${height}] Review English view contains stray Chinese`);
    assert.equal(reviewI18nCheck.koHasScenario, true, `[${width}x${height}] Review Korean phrasebook scenario missing`);
    assert.equal(reviewI18nCheck.koHasHanzi, false, `[${width}x${height}] Review Korean view contains stray Chinese`);

    // Verify multi-snapshot review history switching & Persistent Expression Bank interactions
    const reviewBankCheck = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      const navBtns = Array.from(document.querySelectorAll('header nav button'));
      const reviewBtn = navBtns.find((b) => b.textContent.trim() === '复盘');
      if (!reviewBtn) throw new Error('Review nav button not found');
      reviewBtn.click();
      await new Promise((r) => setTimeout(r, 60));
      await flush();

      // Generate a second report snapshot so history strip shows >= 2 snapshots
      const genBtn = Array.from(document.querySelectorAll('main button')).find((b) =>
        b.textContent.includes('一键生成复盘报告')
      );
      if (!genBtn) throw new Error('Generate Review button not found');
      genBtn.click();
      const started = Date.now();
      while (Date.now() - started < 3500) {
        if (document.querySelectorAll('[data-testid="report-history-item"]').length >= 2) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await flush();

      const snapshotItems = Array.from(document.querySelectorAll('[data-testid="report-history-item"]'));
      const snapshotCount = snapshotItems.length;
      if (snapshotItems[1]) {
        snapshotItems[1].click();
        await flush();
      }
      const secondSelected = snapshotItems[1]?.getAttribute('aria-pressed') === 'true';

      // Switch to Expression Bank sub-tab
      document.querySelector('[data-testid="review-tab-bank"]').click();
      await new Promise((r) => setTimeout(r, 50));
      await flush();

      const cardsBefore = document.querySelectorAll('[data-testid="expression-bank-card"]').length;
      const firstMasterBtn = document.querySelector('[data-testid="expression-bank-card"] [data-testid="expr-status-mastered"]');
      if (firstMasterBtn) {
        firstMasterBtn.click();
        await new Promise((r) => setTimeout(r, 50));
        await flush();
      }

      document.querySelector('[data-testid="bank-filter-status-mastered"]').click();
      await flush();
      const masteredCards = document.querySelectorAll('[data-testid="expression-bank-card"]').length;
      const horizontalOverflow = document.documentElement.scrollWidth > window.innerWidth + 2;

      // Return to Playground for subsequent theme checks
      const studioBtn = Array.from(document.querySelectorAll('header nav button')).find(
        (b) => b.textContent.trim() === '工作台'
      );
      if (studioBtn) studioBtn.click();
      await new Promise((r) => setTimeout(r, 40));
      await flush();

      return { snapshotCount, secondSelected, cardsBefore, masteredCards, horizontalOverflow };
    })()`);
    assert.ok(
      reviewBankCheck.snapshotCount >= 2,
      `[${width}x${height}] Expected >= 2 review report snapshots, got ${reviewBankCheck.snapshotCount}`
    );
    assert.equal(
      reviewBankCheck.secondSelected,
      true,
      `[${width}x${height}] Clicking older snapshot did not activate it`
    );
    assert.ok(
      reviewBankCheck.cardsBefore >= 3,
      `[${width}x${height}] Expected >= 3 auto-accumulated expressions in bank, got ${reviewBankCheck.cardsBefore}`
    );
    assert.equal(
      reviewBankCheck.masteredCards,
      1,
      `[${width}x${height}] Expected 1 mastered expression after marking mastered, got ${reviewBankCheck.masteredCards}`
    );
    assert.equal(
      reviewBankCheck.horizontalOverflow,
      false,
      `[${width}x${height}] Expression Bank caused horizontal overflow`
    );

    // Verify Dark Mode and Light Mode computed styles
    const themeCheck = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      const readRootBg = () => getComputedStyle(document.documentElement).backgroundColor;
      const readCardBg = () => getComputedStyle(document.querySelector('.apple-card')).backgroundColor;
      const parseRgb = (str) => {
        const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
      };

      document.querySelector('[data-testid="theme-switcher"]').click();
      await flush();
      document.querySelector('[data-testid="theme-option-dark"]').click();
      await new Promise((r) => setTimeout(r, 40));
      await flush();
      const darkActive = document.documentElement.classList.contains('dark');
      const darkBg = parseRgb(readRootBg());
      const darkCardBg = parseRgb(readCardBg());

      document.querySelector('[data-testid="theme-switcher"]').click();
      await flush();
      document.querySelector('[data-testid="theme-option-light"]').click();
      await new Promise((r) => setTimeout(r, 40));
      await flush();
      const lightActive = !document.documentElement.classList.contains('dark');
      const lightBg = parseRgb(readRootBg());
      const lightCardBg = parseRgb(readCardBg());

      window.localStorage.clear();
      return { darkActive, darkBg, darkCardBg, lightActive, lightBg, lightCardBg };
    })()`);

    assert.equal(themeCheck.darkActive, true, `[${width}x${height}] Dark class not applied`);
    assert.ok(
      themeCheck.darkBg[0] < 40 && themeCheck.darkBg[1] < 40 && themeCheck.darkBg[2] < 45,
      `[${width}x${height}] Dark canvas background too bright: ${JSON.stringify(themeCheck.darkBg)}`
    );
    assert.ok(
      themeCheck.darkCardBg[0] < 50 && themeCheck.darkCardBg[1] < 50 && themeCheck.darkCardBg[2] < 55,
      `[${width}x${height}] Dark card background too bright: ${JSON.stringify(themeCheck.darkCardBg)}`
    );
    assert.equal(themeCheck.lightActive, true, `[${width}x${height}] Dark class not removed on light`);
    assert.ok(
      themeCheck.lightBg[0] > 230 && themeCheck.lightBg[1] > 230 && themeCheck.lightBg[2] > 230,
      `[${width}x${height}] Light canvas background too dark: ${JSON.stringify(themeCheck.lightBg)}`
    );
    assert.ok(
      themeCheck.lightCardBg[0] > 230 && themeCheck.lightCardBg[1] > 230 && themeCheck.lightCardBg[2] > 230,
      `[${width}x${height}] Light card background too dark: ${JSON.stringify(themeCheck.lightCardBg)}`
    );

    console.log(
      `[PASS] i18n & Theme ${width}x${height}: 4 locales zero-overlap, darkBg=${JSON.stringify(
        themeCheck.darkBg
      )}, darkCard=${JSON.stringify(themeCheck.darkCardBg)}, lightBg=${JSON.stringify(
        themeCheck.lightBg
      )}`
    );
  } finally {
    win.destroy();
  }
}

async function runElectronUpdaterNetChecks() {
  const mockServer = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/beepony/hone/releases/latest') {
        res.writeHead(302, { Location: '/beepony/hone/releases/tag/v0.9.9' });
        res.end();
        return;
      }
      if (req.url === '/beepony/hone/releases/tag/v0.9.9') {
        if ((req.headers.accept || '').includes('application/json')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 1,
              tag_name: 'v0.9.9',
              update_url: '/beepony/hone/releases/tag/v0.9.9',
            })
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(
          '<html><head><meta property="og:url" content="/beepony/hone/releases/tag/v0.9.9"></head></html>'
        );
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });

  try {
    const { port } = mockServer.address();
    const latestUrl = `http://127.0.0.1:${port}/beepony/hone/releases/latest`;

    // 1. Verify Electron net.fetch follows 302 to JSON tag_name even when res.url is empty
    const jsonRes = await net.fetch(latestUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { Accept: 'application/json', 'User-Agent': 'Hone/0.3.19' },
    });
    assert.equal(jsonRes.status, 200, 'Expected 200 after redirect for latest JSON');
    const parsed = JSON.parse(await jsonRes.text());
    assert.equal(parsed.tag_name, 'v0.9.9', 'Expected tag_name v0.9.9 from redirected JSON');

    // 2. Verify Electron net.request manual redirect captures Location tag
    const redirectedTo = await new Promise((resolve) => {
      const req = net.request({ url: latestUrl, method: 'HEAD', redirect: 'manual' });
      req.on('redirect', (_code, _method, redirectUrl) => {
        req.abort();
        resolve(redirectUrl);
      });
      req.on('response', (res) => {
        const loc = res.headers.location;
        resolve(Array.isArray(loc) ? loc[0] : loc || null);
      });
      req.on('error', () => resolve(null));
      req.end();
    });
    assert.ok(
      typeof redirectedTo === 'string' && redirectedTo.includes('/releases/tag/v0.9.9'),
      `Expected redirect URL containing /releases/tag/v0.9.9, got: ${redirectedTo}`
    );

    console.log('[PASS] Electron net updater checks: JSON redirect + HEAD manual redirect verified');
  } finally {
    mockServer.close();
  }
}

async function runWidescreenLayoutChecks(baseUrl, width = 1600, height = 900) {
  const win = await createControlledWindow(baseUrl, width, height);
  try {
    await waitForSelector(win, '[data-testid="polish-result-stage"]');

    const metrics = await win.webContents.executeJavaScript(`(async () => {
      const flush = () => new Promise((r) => requestAnimationFrame(() => r()));
      await flush();
      const headerGrid = document.querySelector('header').firstElementChild;
      const playground = document.querySelector('[data-testid="dashboard-playground-container"]');
      const headerRect = headerGrid.getBoundingClientRect();
      const playgroundRect = playground.getBoundingClientRect();

      const clickNav = (label) => {
        const btn = Array.from(document.querySelectorAll('header nav button')).find((b) =>
          b.textContent.trim().includes(label)
        );
        if (!btn) throw new Error('Nav button not found: ' + label);
        btn.click();
      };

      clickNav('语料库');
      await flush();
      await flush();
      const historyRect = document
        .querySelector('[data-testid="dashboard-history-container"]')
        .getBoundingClientRect();

      clickNav('复盘');
      await flush();
      await flush();
      const reviewRect = document
        .querySelector('[data-testid="dashboard-review-container"]')
        .getBoundingClientRect();

      const settingsBtn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.getAttribute('title') === '模型与设置'
      );
      settingsBtn.click();
      await flush();
      await flush();
      const settingsRect = document
        .querySelector('[data-testid="settings-dialog"]')
        .getBoundingClientRect();

      return {
        headerLeft: Math.round(headerRect.left),
        headerRight: Math.round(headerRect.right),
        headerWidth: Math.round(headerRect.width),
        playgroundLeft: Math.round(playgroundRect.left),
        playgroundRight: Math.round(playgroundRect.right),
        playgroundWidth: Math.round(playgroundRect.width),
        historyWidth: Math.round(historyRect.width),
        reviewWidth: Math.round(reviewRect.width),
        settingsWidth: Math.round(settingsRect.width),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    })()`);

    assert.equal(metrics.horizontalOverflow, false, `[${width}x${height}] Unexpected horizontal overflow`);
    assert.ok(
      Math.abs(metrics.playgroundWidth - 1120) <= 2,
      `[${width}x${height}] Expected playground width ~1120px, got ${metrics.playgroundWidth}px`
    );
    assert.ok(
      Math.abs(metrics.historyWidth - 1120) <= 2,
      `[${width}x${height}] Expected history width ~1120px, got ${metrics.historyWidth}px`
    );
    assert.ok(
      Math.abs(metrics.reviewWidth - 1120) <= 2,
      `[${width}x${height}] Expected review width ~1120px, got ${metrics.reviewWidth}px`
    );
    assert.ok(
      Math.abs(metrics.settingsWidth - 880) <= 2,
      `[${width}x${height}] Expected settings dialog width ~880px, got ${metrics.settingsWidth}px`
    );
    assert.ok(
      Math.abs(metrics.headerLeft - metrics.playgroundLeft) <= 2 &&
        Math.abs(metrics.headerRight - metrics.playgroundRight) <= 2,
      `[${width}x${height}] Header (${metrics.headerLeft}..${metrics.headerRight}) misaligned with content (${metrics.playgroundLeft}..${metrics.playgroundRight})`
    );

    console.log(
      `[PASS] Widescreen ${width}x${height}: playground=${metrics.playgroundWidth}px, history=${metrics.historyWidth}px, review=${metrics.reviewWidth}px, settings=${metrics.settingsWidth}px, headerAligned=true`
    );
  } finally {
    win.destroy();
  }
}

async function runMacBookProScalingChecks(baseUrl, width = 1440, height = 900) {
  const win = await createControlledWindow(baseUrl, width, height);
  try {
    await waitForSelector(win, '[data-testid="polish-result-stage"]');

    const metrics = await win.webContents.executeJavaScript(`(() => {
      const header = document.querySelector('header');
      const headerChildren = Array.from(header.firstElementChild.children).map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right };
      });
      const logoSvg = document.querySelector('[data-testid="brand-lockup"] svg');
      const brandTitle = document.querySelector('[data-testid="brand-title"]');
      const navBtns = Array.from(document.querySelectorAll('header nav button'));
      const modeBtns = Array.from(document.querySelectorAll('[data-testid="mode-segmented-control"] button'));
      const settingsBtn = document.querySelector('header button[aria-label="偏好与模型设置"]');
      const draftTextarea = document.querySelector('textarea');

      const logoRect = logoSvg.getBoundingClientRect();
      const settingsRect = settingsBtn.getBoundingClientRect();
      const navFontSizes = navBtns.map((b) => parseFloat(getComputedStyle(b).fontSize));
      const navHeights = navBtns.map((b) => Math.round(b.getBoundingClientRect().height));
      const modeFontSizes = modeBtns.map((b) => parseFloat(getComputedStyle(b).fontSize));
      const modeHeights = modeBtns.map((b) => Math.round(b.getBoundingClientRect().height));

      return {
        headerHeight: Math.round(header.getBoundingClientRect().height),
        headerNoOverlap:
          headerChildren.length === 3 &&
          headerChildren[0].right <= headerChildren[1].left + 1 &&
          headerChildren[1].right <= headerChildren[2].left + 1,
        logoWidth: Math.round(logoRect.width),
        logoHeight: Math.round(logoRect.height),
        brandTitleFontSize: parseFloat(getComputedStyle(brandTitle).fontSize),
        minNavFontSize: Math.min(...navFontSizes),
        minNavHeight: Math.min(...navHeights),
        minModeFontSize: Math.min(...modeFontSizes),
        minModeHeight: Math.min(...modeHeights),
        settingsBtnHeight: Math.round(settingsRect.height),
        draftFontSize: parseFloat(getComputedStyle(draftTextarea).fontSize),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    })()`);

    assert.equal(metrics.horizontalOverflow, false, `[${width}x${height}] Unexpected horizontal overflow`);
    assert.equal(metrics.headerNoOverlap, true, `[${width}x${height}] Header columns overlapped`);
    assert.ok(
      metrics.headerHeight >= 56 && metrics.headerHeight <= 62,
      `[${width}x${height}] Expected golden header height 56-62px, got ${metrics.headerHeight}px`
    );
    assert.ok(
      metrics.logoWidth === 34 && metrics.logoHeight === 34,
      `[${width}x${height}] Expected golden logo 34x34px, got ${metrics.logoWidth}x${metrics.logoHeight}`
    );
    assert.ok(
      metrics.brandTitleFontSize >= 15.5 && metrics.brandTitleFontSize <= 16.5,
      `[${width}x${height}] Expected golden brand title ~16px, got ${metrics.brandTitleFontSize}px`
    );
    assert.ok(
      metrics.minNavFontSize >= 13.5 && metrics.minNavFontSize <= 14.5 && metrics.minNavHeight >= 28 && metrics.minNavHeight <= 36,
      `[${width}x${height}] Expected golden top nav 13.5-14px / 28-36px tall, got ${metrics.minNavFontSize}px / ${metrics.minNavHeight}px`
    );
    assert.ok(
      metrics.minModeFontSize >= 13 && metrics.minModeFontSize <= 14 && metrics.minModeHeight >= 28 && metrics.minModeHeight <= 36,
      `[${width}x${height}] Expected golden mode tabs 13.5px / 28-36px tall, got ${metrics.minModeFontSize}px / ${metrics.minModeHeight}px`
    );
    assert.ok(
      metrics.settingsBtnHeight >= 32 && metrics.settingsBtnHeight <= 36,
      `[${width}x${height}] Expected golden header settings button 32-36px, got ${metrics.settingsBtnHeight}px`
    );
    assert.ok(
      metrics.draftFontSize >= 14.5 && metrics.draftFontSize <= 15.5,
      `[${width}x${height}] Expected golden draft textarea ~15px, got ${metrics.draftFontSize}px`
    );

    console.log(
      `[PASS] Golden Proportions ${width}x${height}: header=${metrics.headerHeight}px, logo=${metrics.logoWidth}px, title=${metrics.brandTitleFontSize}px, nav=${metrics.minNavFontSize}px/${metrics.minNavHeight}px, mode=${metrics.minModeFontSize}px/${metrics.minModeHeight}px, settings=${metrics.settingsBtnHeight}px`
    );
  } finally {
    win.destroy();
  }
}

async function runAdaptiveRatioWindowChecks(baseUrl, width, height) {
  const win = await createControlledWindow(`${baseUrl}?view=dashboard`, width, height);
  try {
    await waitForSelector(win, '[data-testid="polish-result-stage"]');

    const targetRatio = 1612 / 1866;
    const ratio = width / height;
    assert.ok(
      width < height && Math.abs(ratio - targetRatio) <= 0.003,
      `Expected adaptive aspect ratio ~${targetRatio.toFixed(4)}, got ${width}x${height} (${ratio.toFixed(4)})`
    );

    const dashboardMetrics = await win.webContents.executeJavaScript(`(() => {
      const header = document.querySelector('header');
      const brand = document.querySelector('[data-testid="brand-lockup"]');
      const nav = document.querySelector('header nav');
      const settingsBtn = document.querySelector('[aria-label="偏好与模型设置"]');
      const brandRect = brand.getBoundingClientRect();
      const navRect = nav.getBoundingClientRect();
      const settingsRect = settingsBtn.getBoundingClientRect();
      return {
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        headerHeight: Math.round(header.getBoundingClientRect().height),
        brandRight: Math.round(brandRect.right),
        navLeft: Math.round(navRect.left),
        navRight: Math.round(navRect.right),
        settingsRight: Math.round(settingsRect.right),
        viewportWidth: window.innerWidth,
      };
    })()`);

    assert.ok(
      !dashboardMetrics.horizontalOverflow,
      `Portrait ${width}x${height} dashboard has horizontal overflow`
    );
    assert.ok(
      dashboardMetrics.brandRight <= dashboardMetrics.navLeft + 2,
      `Portrait header brand (${dashboardMetrics.brandRight}) overlaps nav (${dashboardMetrics.navLeft})`
    );
    assert.ok(
      dashboardMetrics.settingsRight <= dashboardMetrics.viewportWidth + 2,
      `Portrait header settings button (${dashboardMetrics.settingsRight}) clips past viewport (${dashboardMetrics.viewportWidth})`
    );

    // Open Settings dialog in portrait mode and confirm zero horizontal overflow
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('[aria-label="偏好与模型设置"]').click();
    })()`);
    await waitForSelector(win, '[data-testid="settings-dialog"]');
    await waitForSelector(win, '[data-testid="provider-priority-section"]');

    const settingsOverflow = await win.webContents.executeJavaScript(`(() => {
      const dialog = document.querySelector('[data-testid="settings-dialog"]');
      const rect = dialog.getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        dialogWidth: Math.round(rect.width),
        viewportWidth: window.innerWidth,
      };
    })()`);

    assert.ok(!settingsOverflow.docOverflow, `Portrait ${width}x${height} settings has overflow`);
    assert.ok(
      settingsOverflow.dialogWidth <= settingsOverflow.viewportWidth,
      `Portrait settings dialog (${settingsOverflow.dialogWidth}px) exceeds viewport (${settingsOverflow.viewportWidth}px)`
    );

    // Close Settings and verify Cloud Sync modal opens with zero horizontal overflow in portrait mode
    await win.webContents.executeJavaScript(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    })()`);
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('[data-testid="cloud-sync-trigger"]').click();
    })()`);
    await waitForSelector(win, '[data-testid="cloud-sync-dialog"]');

    const cloudOverflow = await win.webContents.executeJavaScript(`(() => {
      const dialog = document.querySelector('[data-testid="cloud-sync-dialog"]');
      const rect = dialog.getBoundingClientRect();
      return {
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        dialogWidth: Math.round(rect.width),
        viewportWidth: window.innerWidth,
      };
    })()`);

    assert.ok(!cloudOverflow.docOverflow, `Portrait ${width}x${height} Cloud Sync dialog has overflow`);
    assert.ok(
      cloudOverflow.dialogWidth <= cloudOverflow.viewportWidth,
      `Portrait Cloud Sync dialog (${cloudOverflow.dialogWidth}px) exceeds viewport (${cloudOverflow.viewportWidth}px)`
    );

    console.log(
      `[PASS] Adaptive Ratio ${width}x${height} (ratio=${ratio.toFixed(4)}): header=${dashboardMetrics.headerHeight}px, settingsDialog=${settingsOverflow.dialogWidth}px, overflow=false`
    );
  } finally {
    win.destroy();
  }
}

async function main() {
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'dist/index.html missing; run npm run build first');
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}/`;
  try {
    await runAdaptiveRatioWindowChecks(baseUrl, 806, 933);
    await runAdaptiveRatioWindowChecks(baseUrl, 620, 718);
    await runDashboardLayoutAndFeatureChecks(baseUrl, 1020, 740);
    await runDashboardLayoutAndFeatureChecks(baseUrl, 820, 600);
    await runWidescreenLayoutChecks(baseUrl, 1600, 900);
    await runMacBookProScalingChecks(baseUrl, 1440, 900);
    await runMacBookProScalingChecks(baseUrl, 1040, 740);
    await runSettingsProvidersLayoutChecks(baseUrl, 1020, 740);
    await runSettingsProvidersLayoutChecks(baseUrl, 820, 600);
    await runPopoverCapsuleChecks(baseUrl);
    await runI18nAndThemeChecks(baseUrl, 1020, 740);
    await runI18nAndThemeChecks(baseUrl, 820, 600);
    await runElectronUpdaterNetChecks();
    console.log('[PASS] All Electron E2E geometry and interaction checks passed!');
  } finally {
    server.close();
  }
}

app.on('window-all-closed', (event) => {
  event.preventDefault();
});

app.whenReady().then(async () => {
  try {
    await main();
    app.exit(0);
  } catch (err) {
    console.error('[FAIL] Electron E2E check failed:', err);
    app.exit(1);
  }
});
