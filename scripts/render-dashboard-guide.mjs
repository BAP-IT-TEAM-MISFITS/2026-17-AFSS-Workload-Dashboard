import puppeteer from 'puppeteer';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const browser = await puppeteer.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve('artifacts/AFSS-Dashboard-Guide-2026-11-17.html')).href);
  await page.emulateMediaType('print');
  await page.pdf({
    path: 'artifacts/AFSS-Dashboard-Guide-2026-11-17.pdf',
    format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:8px;color:#65717d;width:100%;padding:0 17mm;display:flex;justify-content:space-between"><span>AFSS Dashboard · Data and application guide · 17 November 2026</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
  });
  console.log(JSON.stringify(await page.evaluate(() => ({ title: document.title, sections: document.querySelectorAll('section').length, words: document.body.innerText.split(/\s+/).length }))));
} finally { await browser.close(); }
