// Headed visual sweep on the Bot Desktop screen with console/network logging.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:5173';
const OUT = '/home/hermes-agent/.hermes/cache/scratch/ui-check';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();

page.on('console', (m) => {
	if (m.type() === 'error' || m.type() === 'warning')
		console.log(`[console.${m.type()}]`, m.text().slice(0, 300));
});
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
page.on('requestfailed', (r) =>
	console.log('[reqfail]', r.url().slice(0, 200), r.failure()?.errorText)
);
page.on('response', (r) => {
	if (r.status() >= 400) console.log(`[http ${r.status()}]`, r.url().slice(0, 200));
});

/** @param {string} name */
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await shot('01-login');
await page.click('[data-testid="signup-toggle"]');
await page.fill('[data-testid="login-name"]', 'Visual Sweep');
await page.fill('[data-testid="login-email"]', 'visual-sweep5@example.invalid');
await page.fill('[data-testid="login-password"]', 'sweep-pass-123');
await page.click('[data-testid="login-submit"]');
await page.waitForURL('**/library', { timeout: 10000 });
await page.waitForLoadState('networkidle');
await shot('03-library-empty');

const seed = [
	{
		citationKey: 'sweep-vaswani',
		entryType: 'article',
		title: 'Attention Is All You Need',
		authors: ['Ashish Vaswani', 'Noam Shazeer'],
		year: 2017,
		doi: '10.48550/arXiv.1706.03762'
	},
	{
		citationKey: 'sweep-devine',
		entryType: 'article',
		title: 'Molecular typing of Chlamydia trachomatis',
		authors: ['Stephen Devine'],
		year: 2022,
		journal: 'Journal of Clinical Microbiology'
	}
];
for (const ref of seed) {
	const res = await ctx.request.post(`${BASE}/api/references`, { data: ref });
	if (!res.ok()) throw new Error(`seed failed: ${res.status()} ${await res.text()}`);
}
await page.reload({ waitUntil: 'networkidle' });
await shot('04-library-seeded');

await page.click('text=sweep-vaswani');
await page.waitForSelector('[data-testid="editor-save"]', { timeout: 10000 });
await page.waitForLoadState('networkidle');
await shot('05-reference-editor');

await page.goto(`${BASE}/references/new`, { waitUntil: 'networkidle' });
await shot('06-reference-new');
await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' });
await shot('07-settings');
await page.goto(`${BASE}/cite`, { waitUntil: 'networkidle' });
await shot('08-cite');
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await shot('09-landing');

await browser.close();
console.log('sweep done');
