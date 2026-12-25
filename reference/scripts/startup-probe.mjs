// scripts/startup-probe.mjs —— 首屏就绪与数值计算耗时探针（需要 preview 已在 4178 常驻）
// 测 3 次冷载：stats.computeMs（60,000 粒子 × 四形态目标点云 + aSeed 逐粒子属性生成）、
// stats.bootMs（脚本启动 → data-ready=1）、stats.firstFrameMs（到首帧渲染完成）与导航耗时。
// 阈值：compute 中位 ≤ 500 ms，boot 中位 ≤ 1500 ms；同时核对 6 万粒子确实在渲染（frames 持续增长）且零 console/page 错误。
import { chromium } from '@playwright/test';

const URL = process.env.LOOM_URL || 'http://127.0.0.1:4178/';
const RUNS = 3;

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const runs = [];
let errors = 0;
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors++;
      console.log('console.error:', m.text());
    }
  });
  page.on('pageerror', (e) => {
    errors++;
    console.log('pageerror:', e.message);
  });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('html[data-ready="1"]', { timeout: 20_000 });
  const f0 = await page.evaluate(() => {
    const w = window.__loom;
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      computeMs: w.stats().computeMs,
      bootMs: w.stats().bootMs,
      firstFrameMs: w.stats().firstFrameMs,
      frames0: w.stats().frames,
      readyAtMs: Math.round(performance.now()),
      navDomContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      canvas: document.querySelectorAll('#loom-canvas').length,
      buttons: document.querySelectorAll('button.btn').length,
      info: w.info(),
    };
  });
  await page.waitForTimeout(600);
  const frames1 = await page.evaluate(() => window.__loom.stats().frames);
  const r = { ...f0, frames1 };
  runs.push(r);
  console.log(
    `run ${i + 1}: computeMs=${r.computeMs} bootMs=${r.bootMs} firstFrameMs=${r.firstFrameMs} readyAt=${r.readyAtMs} DCL=${r.navDomContentLoaded} frames ${r.frames0}→${r.frames1} canvas=${r.canvas} buttons=${r.buttons}`
  );
  console.log(`        gpu=${r.info ? r.info.gpu : 'n/a'} · ${r.info ? r.info.glVersion : ''}`);
  await ctx.close();
}
await browser.close();
const medCompute = median(runs.map((r) => r.computeMs));
const medBoot = median(runs.map((r) => r.bootMs));
const medReady = median(runs.map((r) => r.readyAtMs));
const framesOk = runs.every((r) => r.frames1 - r.frames0 >= 5);
console.log(
  `runs computeMs=[${runs.map((r) => r.computeMs).join(', ')}] bootMs=[${runs.map((r) => r.bootMs).join(', ')}] firstFrameMs=[${runs.map((r) => r.firstFrameMs).join(', ')}] readyAtMs=[${runs.map((r) => r.readyAtMs).join(', ')}]`
);
console.log(
  `median computeMs=${medCompute} ms（阈值 ≤ 500）· median bootMs=${medBoot} ms（阈值 ≤ 1500）· median readyAt=${medReady} ms · 帧循环推进=${framesOk ? 'YES' : 'NO'} · console/page errors=${errors}`
);
const ok = medCompute <= 500 && medBoot <= 1500 && framesOk && errors === 0;
console.log(ok ? 'PASS 首屏预算达标' : 'FAIL 首屏预算超标或有报错');
process.exit(ok ? 0 : 1);
