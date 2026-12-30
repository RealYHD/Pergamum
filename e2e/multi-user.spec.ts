import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Phase 5 multi-user smoke: an owner invites a viewer (and an editor), both
 * sign up through the open dev sign-up, the invite is claimed on their first
 * authenticated request, and the viewer is read-only in UI and API.
 *
 * Emails/citation keys are unique per attempt, so re-runs are safe against
 * the shared dev DB; no teardown beyond closing the extra contexts.
 */

const PASSWORD = 'E2E-Test-2026!';

interface LibraryEntry {
	id: string;
	name: string;
	role: 'owner' | 'editor' | 'viewer';
}

/** Sign up through the UI (sign-up is open when OIDC is not configured). */
async function signUp(page: Page, email: string): Promise<void> {
	await page.goto('/login');
	await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
	await page.getByTestId('signup-toggle').click();
	await page.getByTestId('login-name').fill('E2E');
	await page.getByTestId('login-email').fill(email);
	await page.getByTestId('login-password').fill(PASSWORD);
	await page.getByTestId('login-submit').click();
	await expect(page).toHaveURL(/\/library/);
}

/** GET /api/libraries with the page's session — the listLibraries() shape. */
async function listLibraries(request: APIRequestContext): Promise<LibraryEntry[]> {
	const res = await request.get('/api/libraries');
	expect(res.status()).toBe(200);
	const body = (await res.json()) as { libraries: LibraryEntry[] };
	return body.libraries;
}

/**
 * Pin `libraryId` via the library-switcher UI (bits-ui options carry
 * data-value; both libraries can share a display name, so match on the id).
 * The Select only navigates when the value changes, so when the option is
 * already the active value fall back to the ?libraryId= query param.
 */
async function switchLibrary(page: Page, libraryId: string): Promise<void> {
	await page.getByTestId('library-switcher').click();
	await page.locator(`[role="option"][data-value="${libraryId}"]`).click();
	try {
		await expect
			.poll(() => new URL(page.url()).searchParams.get('libraryId'), { timeout: 3000 })
			.toBe(libraryId);
	} catch {
		await page.goto(`${new URL(page.url()).pathname}?libraryId=${encodeURIComponent(libraryId)}`);
	}
	await expect.poll(() => new URL(page.url()).searchParams.get('libraryId')).toBe(libraryId);
}

test('multi-user: invite, switch, viewer is read-only', async ({ browser, page }) => {
	test.setTimeout(120000);

	const ts = Date.now();
	const ownerEmail = `owner-${ts}@pergamum.test`;
	const viewerEmail = `viewer-${ts}@pergamum.test`;
	const editorEmail = `editor-${ts}@pergamum.test`;
	const ownerKey = `ownerref-${ts}`;
	const viewerKey = `viewerref-${ts}`;
	const editorKey = `editorref-${ts}`;

	// (0) no session -> 401
	expect((await page.request.get('/api/libraries')).status()).toBe(401);

	// (a) owner signs up, lands on /library; create a reference via the API
	await signUp(page, ownerEmail);
	const ownerLibraries = await listLibraries(page.request);
	expect(ownerLibraries.length).toBeGreaterThanOrEqual(1);
	expect(ownerLibraries[0].role).toBe('owner');
	const shared = ownerLibraries[0];

	const created = await page.request.post('/api/references', {
		data: {
			citationKey: ownerKey,
			entryType: 'article',
			title: 'Owner reference',
			authors: ['Owner, Ann'],
			year: 2026
		}
	});
	expect([200, 201]).toContain(created.status());

	// (b) owner invites the invitee as viewer (exact email used at sign-up)
	const invite = await page.request.post(`/api/libraries/${shared.id}/invites`, {
		data: { email: viewerEmail, role: 'viewer' }
	});
	expect(invite.status()).toBe(201);

	// (c) invitee: fresh context, sign up; claim happens on the first
	// authenticated request, so listLibraries() already includes the library.
	const viewerContext = await browser.newContext();
	const viewerPage = await viewerContext.newPage();
	await signUp(viewerPage, viewerEmail);
	const viewerLibraries = await listLibraries(viewerPage.request);
	expect(viewerLibraries.length).toBeGreaterThanOrEqual(2);
	const membership = viewerLibraries.find((entry) => entry.id === shared.id);
	expect(membership, 'owner library claimed by invitee').toBeTruthy();
	expect(membership?.role).toBe('viewer');
	const ownLibrary = viewerLibraries.find((entry) => entry.id !== shared.id);
	expect(ownLibrary).toBeTruthy();

	// (d) 2+ libraries -> switcher visible; switch into the shared library.
	// Reload first: the initial post-signup load may have listed libraries
	// before the invitee's own default library was created.
	await viewerPage.goto('/library');
	await viewerPage.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
	await expect(viewerPage.getByTestId('library-switcher')).toBeVisible();
	// Two-step through the UI: own library first makes the second selection a
	// real value change (a no-op selection would not navigate).
	await switchLibrary(viewerPage, ownLibrary!.id);
	await switchLibrary(viewerPage, shared.id);
	// Same-route client navigation keeps the page component alive, and
	// `references` is a $state initialized only once from data.references —
	// reload so the table shows the server-rendered rows of the library the
	// switcher just pinned (deep-link freshness).
	await viewerPage.reload();
	await viewerPage.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');

	// (e) viewer read-only: the owner's reference is visible, no edit/delete
	const ownerRow = viewerPage.locator('[data-testid=reference-row]').filter({ hasText: ownerKey });
	await expect(ownerRow).toHaveCount(1);
	await expect(ownerRow.first().locator('[data-testid=row-edit]')).toHaveCount(0);
	await expect(ownerRow.first().locator('[data-testid=row-delete]')).toHaveCount(0);

	const viewerWrite = await viewerPage.request.post(
		`/api/references?libraryId=${encodeURIComponent(shared.id)}`,
		{
			data: {
				citationKey: viewerKey,
				entryType: 'article',
				title: 'Viewer write must fail',
				authors: ['Viewer, Val'],
				year: 2026
			}
		}
	);
	expect(viewerWrite.status()).toBe(403);

	const viewerList = await viewerPage.request.get(
		`/api/references?libraryId=${encodeURIComponent(shared.id)}`
	);
	expect(viewerList.status()).toBe(200);
	const listed = (await viewerList.json()) as { references: Array<{ citationKey: string }> };
	expect(listed.references.some((ref) => ref.citationKey === ownerKey)).toBe(true);

	// (f) editor path: invite, sign up, write succeeds
	const editorInvite = await page.request.post(`/api/libraries/${shared.id}/invites`, {
		data: { email: editorEmail, role: 'editor' }
	});
	expect(editorInvite.status()).toBe(201);

	const editorContext = await browser.newContext();
	const editorPage = await editorContext.newPage();
	await signUp(editorPage, editorEmail);
	const editorWrite = await editorPage.request.post(
		`/api/references?libraryId=${encodeURIComponent(shared.id)}`,
		{
			data: {
				citationKey: editorKey,
				entryType: 'article',
				title: 'Editor write succeeds',
				authors: ['Editor, Ed'],
				year: 2026
			}
		}
	);
	expect([200, 201]).toContain(editorWrite.status());

	await editorContext.close();
	await viewerContext.close();
});
