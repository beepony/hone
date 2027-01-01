// Real-app benchmark: launches a packaged Hone.app with an isolated user-data
// directory and measures it over the Chrome DevTools Protocol.
//
//   node scripts/perf/bench.mjs --app <Hone.app> --label before --out <dir>
//        [--runs 10] [--records 2000] [--shots]
//        [--memory]  only sample memory: peak in use, settled, and after a forced GC
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};
const appPath = path.resolve(option('app', ''));
const label = option('label', 'run');
const outDir = path.resolve(option('out', '.'));
const launchRuns = Number(option('runs', 10));
const recordCount = Number(option('records', 2000));
const idleMs = Number(option('idle', 10000));
const backgroundMs = Number(option('background', 20000));
const withShots = args.includes('--shots');
const port = 9400 + Math.floor(Math.random() * 400);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};
const summarize = (values) => ({
  n: values.length,
  median: Number(quantile(values, 0.5).toFixed(2)),
  p95: Number(quantile(values, 0.95).toFixed(2)),
  min: Number(Math.min(...values).toFixed(2)),
});

function seedState(count) {
  const sentences = [
    'Hi team, I am writing to confirm the store sync issue was fix yesterday and we will keep monitor it.',
    'Could you please help to check the report again because the number looks not correct for last week?',
    'We has finished the migration, but there is still some small problems need to be solve before Friday.',
  ];
  const revised = [
    "Hi team, I'm confirming that the store sync issue was fixed yesterday. We'll keep monitoring it.",
    "Could you check the report again? Last week's numbers don't look right.",
    "We've finished the migration, but a few small issues still need to be solved before Friday.",
  ];
  const start = Date.parse('2026-12-31T12:00:00.000Z');
  const types = ['polish', 'polish', 'polish', 'translate', 'reply', 'summarize'];
  const records = Array.from({ length: count }, (_, index) => {
    const createdAt = new Date(start - index * 47 * 60 * 1000).toISOString();
    return {
      id: `bench-${index}`,
      createdAt,
      updatedAt: createdAt,
      sourceApp: ['Slack', 'Outlook', 'Notes'][index % 3],
      recordType: types[index % types.length],
      originalText: `${sentences[index % 3]} ${sentences[(index + 1) % 3]} #${index}`,
      adoptedText: `${revised[index % 3]} ${revised[(index + 1) % 3]} #${index}`,
      adoptedTone: ['natural', 'polite', 'formal', 'concise'][index % 4],
      oneLineTip: 'Prefer the past participle after "was".',
      issueTags: ['grammar'],
      modelUsed: 'bench',
      isStarred: index % 9 === 0,
    };
  });
  return {
    records,
    reports: [],
    expressions: [],
    settings: {
      demoMode: true,
      language: 'zh-CN',
      theme: 'light',
      privacyMaskingDefaultMigrated: true,
      legacyDefaultGlossaryCleaned: true,
      enablePrivacyMasking: false,
    },
  };
}

class CdpSession {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
  }
  async open() {
    this.socket = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = () => reject(new Error('CDP connection failed'));
    });
    this.socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    };
    return this;
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text
      );
    }
    return result.result.value;
  }
  close() {
    this.socket.close();
  }
}

async function listTargets() {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    return await response.json();
  } catch {
    return [];
  }
}

async function connectView(view, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const target = (await listTargets()).find((item) => item.url.includes(`view=${view}`));
    if (target) return new CdpSession(target.webSocketDebuggerUrl).open();
    await sleep(10);
  }
  throw new Error(`No ${view} target`);
}

async function launch(userDataDir) {
  const binary = path.join(appPath, 'Contents/MacOS/Hone');
  const spawnedAt = Date.now();
  const child = spawn(
    binary,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${port}`,
      '--disable-backgrounding-occluded-windows',
    ],
    { stdio: 'ignore' }
  );
  const killOnExit = () => child.kill('SIGKILL');
  process.once('exit', killOnExit);
  child.once('exit', () => process.off('exit', killOnExit));
  const page = await connectView('dashboard');
  const ready = await page.evaluate(`new Promise((resolve) => {
    const check = () => {
      const paint = performance.getEntriesByName('first-contentful-paint')[0];
      const footer = document.body?.innerText.includes('${recordCount}');
      if (paint && footer) {
        resolve({
          origin: performance.timeOrigin,
          fcp: performance.timeOrigin + paint.startTime,
          ready: Date.now(),
        });
      } else setTimeout(check, 4);
    };
    check();
  })`);
  return {
    child,
    page,
    timings: {
      navigationStart: ready.origin - spawnedAt,
      firstContentfulPaint: ready.fcp - spawnedAt,
      dataReady: ready.ready - spawnedAt,
    },
  };
}

async function quit({ child, page }) {
  page?.close();
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await Promise.race([exited, sleep(4000)]);
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  await sleep(400);
}

function processTree(rootPid) {
  const rows = execFileSync('/bin/ps', ['-axo', 'pid=,ppid=,rss=,command='], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/))
    .filter(Boolean)
    .map((match) => ({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      rssMb: Number(match[3]) / 1024,
      command: match[4],
    }));
  const wanted = new Set([rootPid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of rows) {
      if (wanted.has(row.ppid) && !wanted.has(row.pid)) {
        wanted.add(row.pid);
        grew = true;
      }
    }
  }
  return rows.filter((row) => wanted.has(row.pid));
}

function readFootprintMb(pid) {
  try {
    const text = execFileSync('/usr/bin/footprint', ['-p', String(pid)], { encoding: 'utf8' });
    const match = text.match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/i);
    if (!match) return null;
    const scale = { KB: 1 / 1024, MB: 1, GB: 1024 }[match[2].toUpperCase()];
    return Number(match[1]) * scale;
  } catch {
    return null;
  }
}

function measureMemory(rootPid) {
  const processes = processTree(rootPid).map((row) => ({
    type: row.command.match(/--type=([\w-]+)/)?.[1] || 'main',
    rssMb: Number(row.rssMb.toFixed(1)),
    footprintMb: readFootprintMb(row.pid),
  }));
  const total = (key) =>
    processes.some((item) => item[key] === null)
      ? null
      : Number(processes.reduce((sum, item) => sum + item[key], 0).toFixed(1));
  return { footprintMb: total('footprintMb'), rssMb: total('rssMb'), processes };
}

const inPageHelpers = `
  window.__bench = {
    click(text) {
      const button = [...document.querySelectorAll('button')].find(
        (item) => item.textContent.trim() === text && item.offsetParent !== null
      );
      if (!button) throw new Error('Missing button ' + text);
      button.click();
    },
    painted: () => new Promise((resolve) =>
      requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = resolve; c.port2.postMessage(0); })),
    async until(predicate, timeout = 20000) {
      const end = performance.now() + timeout;
      while (performance.now() < end) {
        if (predicate()) return;
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      throw new Error('Timed out: ' + predicate);
    },
    setValue(element, value) {
      const proto = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    },
  }; true`;

async function repeat(count, task) {
  const values = [];
  for (let index = 0; index < count; index += 1) values.push(await task(index));
  return summarize(values);
}

async function measureInteractions(page) {
  await page.evaluate(inPageHelpers);
  const result = {};

  result.getStateMs = await repeat(20, () =>
    page.evaluate(`(async () => {
      const start = performance.now(); await honeApi.getState(); return performance.now() - start;
    })()`)
  );

  result.saveRecordMs = await repeat(20, (index) =>
    page.evaluate(`(async () => {
      const start = performance.now();
      await honeApi.saveRecord({
        id: 'bench-save-${index}', createdAt: new Date().toISOString(), sourceApp: 'Notes',
        recordType: 'polish', originalText: 'a ${index}', adoptedText: 'b ${index}',
        adoptedTone: 'natural', oneLineTip: '', issueTags: [], modelUsed: 'bench', isStarred: false,
      });
      return performance.now() - start;
    })()`)
  );
  await sleep(800);

  result.typingFrameMs = await repeat(40, (index) =>
    page.evaluate(`(async () => {
      const area = document.querySelector('#hone-draft-input');
      const start = performance.now();
      __bench.setValue(area, 'Typing sample '.repeat(20) + ${index});
      void area.offsetHeight;
      return performance.now() - start;
    })()`)
  );

  result.openHistoryMs = await repeat(8, async () => {
    const value = await page.evaluate(`(async () => {
      const start = performance.now();
      __bench.click('语料库');
      await __bench.until(() => document.querySelector('[data-testid="history-record-card"]'));
      await __bench.painted();
      return performance.now() - start;
    })()`);
    await page.evaluate(`(async () => { __bench.click('工作台'); await __bench.painted(); })()`);
    await sleep(120);
    return value;
  });

  await page.evaluate(`(async () => {
    __bench.click('语料库');
    await __bench.until(() => document.querySelector('[data-testid="history-record-card"]'));
    await __bench.painted();
  })()`);
  result.historyDomNodes = await page.evaluate(`document.querySelectorAll('*').length`);

  result.searchKeystrokeMs = await repeat(10, (index) =>
    page.evaluate(`(async () => {
      const input = document.querySelector('[data-testid="dashboard-history-container"] input');
      const start = performance.now();
      __bench.setValue(input, ${JSON.stringify(['m', 'mi', 'mig', 'migr', 'migration'])}[${index % 5}]);
      await __bench.painted();
      return performance.now() - start;
    })()`)
  );
  await page.evaluate(`(async () => {
    __bench.setValue(document.querySelector('[data-testid="dashboard-history-container"] input'), '');
    await __bench.painted();
  })()`);
  await sleep(300);

  result.toggleStarMs = await repeat(10, () =>
    page.evaluate(`(async () => {
      const star = document.querySelector('[data-testid="history-record-card"] button svg.lucide-star');
      const before = star.getAttribute('class');
      const start = performance.now();
      star.closest('button').click();
      await __bench.until(() =>
        document.querySelector('[data-testid="history-record-card"] button svg.lucide-star')
          .getAttribute('class') !== before);
      await __bench.painted();
      return performance.now() - start;
    })()`)
  );
  await page.evaluate(`(async () => { __bench.click('工作台'); await __bench.painted(); })()`);
  await sleep(500);

  await page.send('Performance.enable');
  const readTaskSeconds = async () =>
    (await page.send('Performance.getMetrics')).metrics.find((item) => item.name === 'TaskDuration')
      .value;
  result.streamRendererCpuMs = await repeat(5, async (index) => {
    const before = await readTaskSeconds();
    await page.evaluate(`(async () => {
      const sentence = 'We has finish the migration and will keep monitor the result. ';
      __bench.setValue(document.querySelector('#hone-draft-input'), sentence.repeat(40) + ${index});
      await __bench.painted();
      const card = document.querySelector('[data-testid="draft-input-card"]');
      [...card.querySelectorAll('button')].find((item) => item.textContent.trim() === '润色').click();
      await new Promise((resolve) => setTimeout(resolve, 60));
      await __bench.until(() => document.querySelector('[data-testid="polish-result-stage"]'), 60000);
      await __bench.painted();
    })()`);
    return ((await readTaskSeconds()) - before) * 1000;
  });
  return result;
}

async function captureScreens(page, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const shoot = async (name) => {
    await sleep(450);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const setTheme = (theme) =>
    page.evaluate(`(async () => {
      document.querySelector('[data-testid="theme-switcher"]').click();
      await __bench.until(() => document.querySelector('[data-testid="theme-option-${theme}"]'));
      document.querySelector('[data-testid="theme-option-${theme}"]').click();
      await __bench.painted();
    })()`);
  const click = (text) => page.evaluate(`__bench.click(${JSON.stringify(text)})`);

  await page.evaluate(inPageHelpers);
  for (const theme of ['light', 'dark']) {
    await setTheme(theme);
    await click('工作台');
    await shoot(`${theme}-1-playground`);
    await click('翻译');
    await shoot(`${theme}-2-translate-empty`);
    await click('快回');
    await shoot(`${theme}-3-reply`);
    await click('润色');
    await click('语料库');
    await shoot(`${theme}-4-history`);
    await click('复盘');
    await shoot(`${theme}-5-review`);
    await click('工作台');
    await page.evaluate(`document.querySelector('[data-testid="panel-settings-btn"]').click()`);
    await shoot(`${theme}-6-settings`);
    await page.evaluate(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
    );
    await page.evaluate(`document.querySelector('[data-testid="cloud-sync-trigger"]').click()`);
    await shoot(`${theme}-7-cloud`);
    await page.evaluate(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
    );
  }
  await setTheme('light');
}

function createUserData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hone-bench-'));
  fs.writeFileSync(path.join(dir, 'hone-state.json'), JSON.stringify(seedState(recordCount)));
  return dir;
}

async function measureMemoryProfile() {
  const samples = [];
  for (let index = 0; index < Number(option('runs', 3)); index += 1) {
    const userData = createUserData();
    try {
      const session = await launch(userData);
      await sleep(idleMs);
      const sample = { idle: measureMemory(session.child.pid).footprintMb, peak: 0 };
      let active = true;
      const interactions = measureInteractions(session.page).finally(() => {
        active = false;
      });
      while (active) {
        sample.peak = Math.max(sample.peak, measureMemory(session.child.pid).footprintMb ?? 0);
        await sleep(250);
      }
      await interactions;
      await sleep(5000);
      sample.after5s = measureMemory(session.child.pid).footprintMb;
      await sleep(55000);
      sample.after60s = measureMemory(session.child.pid).footprintMb;
      await session.page.send('HeapProfiler.collectGarbage');
      await sleep(3000);
      const collected = measureMemory(session.child.pid);
      sample.afterGc = collected.footprintMb;
      sample.processesAfterGc = collected.processes;
      samples.push(sample);
      await quit(session);
    } finally {
      fs.rmSync(userData, { recursive: true, force: true });
    }
  }
  const keys = ['idle', 'peak', 'after5s', 'after60s', 'afterGc'];
  const summary = Object.fromEntries(
    keys.map((key) => [key, summarize(samples.map((item) => item[key]))])
  );
  return { label, recordCount, summary, samples };
}

async function main() {
  if (args.includes('--memory')) {
    fs.mkdirSync(outDir, { recursive: true });
    const report = await measureMemoryProfile();
    fs.writeFileSync(
      path.join(outDir, `${label}-memory.json`),
      `${JSON.stringify(report, null, 2)}\n`
    );
    console.log(JSON.stringify(report.summary, null, 2));
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });
  const report = {
    label,
    recordCount,
    machine: { cpu: os.cpus()[0]?.model, memoryGb: os.totalmem() / 2 ** 30, os: os.release() },
  };

  const userData = createUserData();
  try {
    await quit(await launch(userData));
    const timings = [];
    for (let index = 0; index < launchRuns; index += 1) {
      const session = await launch(userData);
      timings.push(session.timings);
      await quit(session);
    }
    report.startup = Object.fromEntries(
      Object.keys(timings[0]).map((key) => [key, summarize(timings.map((item) => item[key]))])
    );

    const session = await launch(userData);
    await sleep(idleMs);
    report.memoryIdle = measureMemory(session.child.pid);
    report.interactions = await measureInteractions(session.page);
    await sleep(5000);
    report.memoryAfterUse = measureMemory(session.child.pid);
    if (withShots) await captureScreens(session.page, path.join(outDir, `${label}-screens`));
    await session.page.evaluate(`setTimeout(() => window.close(), 50); true`);
    await sleep(backgroundMs);
    report.memoryBackground = measureMemory(session.child.pid);
    await quit(session);
  } finally {
    fs.rmSync(userData, { recursive: true, force: true });
  }

  const file = path.join(outDir, `${label}.json`);
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}

await main();
