/* A headless page with the app's modules within reach. */
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/opt/node-tools/')('playwright');
export async function browser({ corpus = null, ...opts } = {}) {
  const site = await serve(0, corpus), b = await chromium.launch(), ctx = await b.newContext(opts), page = await ctx.newPage(), log = [];
  page.on('console', m => { if (m.type() === 'error' || process.env.LOG) log.push(`${m.type()}: ${m.text()}`); }); page.on('pageerror', e => log.push('uncaught: ' + (e.stack || e)));
  return { page, ctx, b, site, log, close: async () => { await b.close(); site.close(); } };
}
