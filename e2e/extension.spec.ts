import test, { expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Phase 4 gate: capture a real paper (arXiv abs page) through the built
 * extension popup into the running dev server, metadata + PDF attachment.
 *
 * The unpacked extension is loaded into a persistent Chromium context; the
 * popup page is opened directly from the extension id discovered via the
 * background service worker. Not part of CI (CI runs vitest only).
 */
const EXT_PATH = path.resolve(import.meta.dirname, '../extension/.output/chrome-mv3');
const SERVER = 'http://localhost:5173';
const ARXIV_URL = 'https://arxiv.org/abs/1706.03762';

// Signup + live lookup + PDF download/upload exceeds the 30s default.
test.setTimeout(180_000);

test('extension captures an arXiv paper with metadata and PDF', async () => {
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pergamum-ext-e2e-'));
	const context = await chromium.launchPersistentContext(userDataDir, {
		channel: 'chromium',
		headless: true,
		args: [
			`--disable-extensions-except=${EXT_PATH}`,
			`--load-extension=${EXT_PATH}`,
			'--no-sandbox'
		]
	});

	const email = `e2e-ext-${Date.now()}@pergamum.test`;
	const password = 'E2E-Test-2026!';
	let referenceId: string | null = null;

	try {
		// (1) session + token on the web app
		const page = await context.newPage();
		await page.goto(`${SERVER}/login`);
		await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
		await page.getByTestId('signup-toggle').click();
		await page.getByTestId('login-name').fill('Extension E2E');
		await page.getByTestId('login-email').fill(email);
		await page.getByTestId('login-password').fill(password);
		await page.getByTestId('login-submit').click();
		await expect(page).toHaveURL(/\/library/);

		await page.goto(`${SERVER}/settings`);
		await page.getByTestId('settings-token-create-input').fill('extension e2e');
		await page.getByTestId('settings-token-create-submit').click();
		const tokenEl = page.getByTestId('settings-token-plaintext');
		await expect(tokenEl).toBeVisible();
		const token = (await tokenEl.textContent())?.trim() ?? '';
		expect(token.startsWith('pgt_')).toBe(true);

		// (2) extension id via the background service worker
		const [sw] = context.serviceWorkers();
		const extensionId = new URL((sw ?? (await context.waitForEvent('serviceworker'))).url()).host;

		// (3) arXiv page, then drive the popup
		const paperPage = await context.newPage();
		await paperPage.goto(ARXIV_URL);
		const popup = await context.newPage();
		await popup.goto(`chrome-extension://${extensionId}/popup.html`);
		await popup.getByTestId('popup-server-url').fill(SERVER);
		await popup.getByTestId('popup-token').fill(token);
		await popup.getByTestId('popup-save-settings').click();
		await expect(popup.getByTestId('popup-status')).toContainText('settings saved');

		// The popup reads the *active* tab (as it does when opened from the
		// toolbar); in E2E both pages are tabs in one window, so raise the
		// paper tab before capturing.
		await paperPage.bringToFront();
		await popup.getByTestId('popup-capture').click();
		await expect(popup.getByTestId('popup-status')).toContainText('looked up', {
			timeout: 30_000
		});
		await expect(popup.getByTestId('popup-preview')).not.toBeEmpty();

		await popup.getByTestId('popup-save').click();
		await expect(popup.getByTestId('popup-status')).toContainText(/saved/, {
			timeout: 60_000
		});

		// (4) server-side verification: reference + PDF attachment
		const list = await page.request.get(`${SERVER}/api/references?search=attention`);
		const body = (await list.json()) as { references: { id: string; title?: string }[] };
		expect(body.references.length).toBe(1);
		referenceId = body.references[0].id;

		const attachments = await page.request.get(
			`${SERVER}/api/references/${referenceId}/attachments`
		);
		const attachmentBody = (await attachments.json()) as { attachments: { filename: string }[] };
		expect(attachmentBody.attachments.length).toBe(1);
	} finally {
		if (referenceId) {
			// cookies live on the login page context; reuse any page for auth
			const authPage = context.pages()[0];
			await authPage?.request.delete(`${SERVER}/api/references/${referenceId}`);
		}
		await context.close();
		fs.rmSync(userDataDir, { recursive: true, force: true });
	}
});
