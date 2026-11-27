import puppeteer from 'puppeteer';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await puppeteer.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve('docs/AFSS-Workflow.html')).href);
  await page.pdf({ path: 'docs/AFSS-Workflow.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  for (const width of [1280, 390]) {
    await page.setViewport({ width, height: 900 });
    console.log(await page.evaluate(() => ({
      title: document.title,
      sections: document.querySelectorAll('section').length,
      width: innerWidth,
      overflow: document.documentElement.scrollWidth > innerWidth,
    })));
  }
} finally {
  await browser.close();
}
