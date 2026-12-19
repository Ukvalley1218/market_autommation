// node e2e/shots.mjs <outDir> <role> <theme> <width> <path...>
import { chromium } from '@playwright/test';
import { demo, admin, signIn } from './helpers.js';
const [out, role, theme, width, ...paths] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: Number(width), height: 900 }, baseURL: 'http://localhost:5173', colorScheme: theme });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 300)));
p.setDefaultTimeout(20000);
if (role !== 'none') { await p.goto('/login'); await p.getByLabel('Email').waitFor(); await signIn(p, role === 'admin' ? admin : demo(role)); }
for (const path of paths) { await p.goto(path); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/${role}-${theme}-${width}${path.replace(/\W+/g, '_')}.png`, fullPage: true }); }
await b.close();
