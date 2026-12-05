import fs from 'node:fs';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';

const chrome = await launch({
  chromePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  chromeFlags: ['--headless=new', '--no-sandbox'],
});

try {
  const config = {
    extends: 'lighthouse:default',
    settings: {
      onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      formFactor: 'mobile',
      screenEmulation: { mobile: true, width: 390, height: 844, deviceScaleFactor: 3, disabled: false },
      throttlingMethod: 'simulate',
    },
  };
  const result = await lighthouse('http://localhost:8080/', { port: chrome.port, output: 'json', logLevel: 'error' }, config);
  const { lhr, report } = result;
  fs.mkdirSync('screenshots', { recursive: true });
  fs.writeFileSync('screenshots/lighthouse-mobile.json', report);
  const scores = Object.fromEntries(Object.entries(lhr.categories).map(([key, value]) => [key, Math.round(value.score * 100)]));
  console.log('SCORES', JSON.stringify(scores));
  for (const [key, category] of Object.entries(lhr.categories)) {
    console.log(`\n[${key}] ${Math.round(category.score * 100)}`);
    for (const ref of category.auditRefs) {
      const audit = lhr.audits[ref.id];
      if (audit && audit.score !== null && audit.score < 1 && audit.scoreDisplayMode !== 'notApplicable') {
        console.log(` - ${ref.id}: ${audit.score} ${audit.title}`);
      }
    }
  }
} finally {
  await chrome.kill();
}
