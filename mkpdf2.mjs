import { chromium } from 'playwright-core';
import fs from 'fs';
const TOK = fs.readFileSync('/tmp/book_t','utf8').trim();
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args:['--no-sandbox'] });
const c = await b.newContext({ viewport: { width: 900, height: 1400 }, deviceScaleFactor: 2 });
await c.addInitScript((t)=>localStorage.setItem('hk_token',t), TOK);
const p = await c.newPage();
await p.goto('https://alia113.github.io/hikayatna/?v=32', { waitUntil:'networkidle' });
await p.evaluate(()=>{ location.hash='#/book'; });
await p.waitForSelector('.pg', { timeout: 25000 });
await p.waitForTimeout(2500);
await p.evaluate(()=>{ document.querySelectorAll('.pg')[2].scrollIntoView(); });
await p.waitForTimeout(500);
await p.screenshot({ path: '/downloads/book-tpl1-page.png' });
for (const item of [[1,'tpl2'],[2,'tpl3']]) {
  const i = item[0], name = item[1];
  await p.evaluate((n)=>{ document.querySelectorAll('#tplbar .chip')[n].click(); }, i);
  await p.waitForTimeout(700);
  await p.emulateMedia({ media: 'print' });
  await p.pdf({ path: '/workspace/hikayatna/book-' + name + '.pdf', printBackground: true, preferCSSPageSize: true });
  await p.emulateMedia({ media: 'screen' });
  await p.evaluate(()=>{ document.querySelectorAll('.pg')[2].scrollIntoView(); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: '/downloads/book-' + name + '-page.png' });
  console.log(name, 'done');
}
await b.close();
