import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const websiteDir = path.resolve(process.cwd(), 'website');

describe('Static Website (GitHub Pages)', () => {
  it('includes all required static assets and nojekyll marker', () => {
    for (const file of ['index.html', 'styles.css', 'app.js', 'favicon.svg', 'icon.png', '.nojekyll']) {
      expect(fs.existsSync(path.join(websiteDir, file)), `missing website/${file}`).toBe(true);
    }
  });

  it('features the Hone slogan, balanced Bento layout, corpus/review showcase, and release download links', () => {
    const html = fs.readFileSync(path.join(websiteDir, 'index.html'), 'utf8');
    const js = fs.readFileSync(path.join(websiteDir, 'app.js'), 'utf8');

    expect(html).toContain('Words shape worlds');
    expect(html).toContain('id="growth"');
    expect(html).toContain('个人写作语料库');
    expect(html).toContain('周期复盘与成长洞察');
    expect(html).toContain('https://github.com/beepony/hone/releases/download/');

    const bentoMatch = html.match(/<div class="bento-grid">([\s\S]*?)<\/div>\s*<\/div>\s*<\/section>/);
    expect(bentoMatch).toBeTruthy();
    const cards = Array.from((bentoMatch?.[1] || '').matchAll(/<article class="([^"]+)"/g)).map((m) =>
      m[1].includes('span-2') ? 2 : 1
    );
    expect(cards).toEqual([2, 1, 1, 2]);

    expect(js).toContain('./latest.json');
    expect(js).toContain('beepony/hone');
  });

  it('links to the GitHub Pages website in both Chinese and English READMEs', () => {
    const readmeZh = fs.readFileSync(path.resolve(process.cwd(), 'README.md'), 'utf8');
    const readmeEn = fs.readFileSync(path.resolve(process.cwd(), 'README.en.md'), 'utf8');

    expect(readmeZh).toContain('https://beepony.github.io/hone/');
    expect(readmeEn).toContain('https://beepony.github.io/hone/');
  });
});
