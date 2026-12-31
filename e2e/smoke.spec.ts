import { test, expect } from '@playwright/test';

/** Build a minimal one-page PDF with selectable text (correct xref offsets). */
function minimalPdf(text: string): Buffer {
	const content = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
		`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
	];
	let pdf = '%PDF-1.4\n';
	const offsets: number[] = [];
	objects.forEach((body, i) => {
		offsets.push(Buffer.byteLength(pdf));
		pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
	});
	const xrefPos = Buffer.byteLength(pdf);
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
	return Buffer.from(pdf);
}

test('pergamum phase 3 smoke', async ({ page }) => {
	const email = `e2e-${Date.now()}@pergamum.test`;
	const password = 'E2E-Test-2026!';

	// (1) signup
	await page.goto('/login');
	await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
	await page.getByTestId('signup-toggle').click();
	await page.getByTestId('login-name').fill('E2E');
	await page.getByTestId('login-email').fill(email);
	await page.getByTestId('login-password').fill(password);
	await page.getByTestId('login-submit').click();
	await expect(page).toHaveURL(/\/library/);

	// (2) import 2-entry BibTeX via the Import / Export drawer
	await page.getByTestId('import-export-open').click();
	await expect(page.getByTestId('import-export-drawer')).toBeVisible();
	const fixture =
		`@article{a, title={DNA barcode one}, author={Smith}, year={2020}, customField={cf1}}\n` +
		`@article{b, title={Other paper}, author={Jones}, year={2021}}`;
	await page.getByTestId('import-textarea').fill(fixture);
	// shadcn Select is a bits-ui combobox button, not a native <select>.
	await page.getByTestId('import-format').click();
	await page.getByRole('option', { name: 'bibtex' }).click();
	await page.getByTestId('import-submit').click();
	const report = page.getByTestId('import-report');
	await expect(report).toContainText('imported 2');
	await expect(page.locator('[data-testid=reference-row]')).toHaveCount(2);
	await page.getByTestId('import-export-close').click();
	await expect(page.getByTestId('import-export-drawer')).toBeHidden();

	// (3) search 'dna' -> 1 row
	await page.getByTestId('search-input').fill('dna');
	await expect(page.locator('[data-testid=reference-row]')).toHaveCount(1);

	// (4) citation key opens the edit drawer in place (no navigation)
	await page.locator('[data-testid=reference-row] [data-testid=row-open]').first().click();
	await expect(page.getByTestId('edit-drawer')).toBeVisible();
	await expect(page).toHaveURL(/\/library/);
	// "Open as page" is the escape hatch to the full-page editor
	await page.getByTestId('open-as-page').click();
	await expect(page).toHaveURL(/\/references\//);
	await page.getByTestId('editor-title').fill('Renamed by E2E');
	await page.getByTestId('editor-save').click();
	await expect(page).toHaveURL(/\/library/);
	await page.getByTestId('search-input').fill('');
	const renamedRow = page.locator('[data-testid=reference-row]').first();
	await expect(renamedRow).toContainText('Renamed by E2E');

	// (5) upload attachment via the drawer opened from the citation key
	await renamedRow.locator('[data-testid=row-open]').click();
	await expect(page.getByTestId('edit-drawer')).toBeVisible();
	await expect(page).toHaveURL(/\/library/);
	await page.getByTestId('attachment-upload').setInputFiles({
		name: 'test.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4\n%E2E\n%%EOF')
	});
	await expect(page.locator('[data-testid=attachment-row]').first()).toBeVisible();

	// (5b) drag-and-drop a second file onto the dropzone
	await page.evaluate(() => {
		const zone = document.querySelector('[data-testid="attachment-dropzone"]') as HTMLElement;
		const dt = new DataTransfer();
		dt.items.add(
			new File(['%PDF-1.4\n%E2E-dropped\n%%EOF'], 'dropped.pdf', { type: 'application/pdf' })
		);
		zone.dispatchEvent(
			new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })
		);
		zone.dispatchEvent(
			new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
		);
	});
	await expect(page.locator('[data-testid=attachment-row]')).toHaveCount(2);
	await expect(page.locator('[data-testid=attachment-row]').first()).toContainText('dropped.pdf');

	// (5c) annotate a real PDF in the viewer and reload: highlight persists
	await page.getByTestId('attachment-upload').setInputFiles({
		name: 'annotatable.pdf',
		mimeType: 'application/pdf',
		buffer: minimalPdf('Hello Pergamum annotation')
	});
	const annotRow = page
		.locator('[data-testid=attachment-row]')
		.filter({ hasText: 'annotatable.pdf' });
	await expect(annotRow).toBeVisible();
	const annotId = await annotRow.getAttribute('data-id');
	await page.goto(`/view/${annotId}`);
	await expect(page).toHaveURL(/\/view\//);
	await expect(page.getByTestId('annotation-pages')).toBeVisible();
	await page.waitForFunction(() =>
		[...document.querySelectorAll('.textLayer span')].some((s) =>
			s.textContent?.includes('Hello Pergamum annotation')
		)
	);
	// Select the rendered text, then fire mouseup (the highlight trigger).
	await page.evaluate(() => {
		const span = [...document.querySelectorAll('.textLayer span')].find((s) =>
			s.textContent?.includes('Hello Pergamum annotation')
		);
		if (!span || !span.firstChild) throw new Error('text layer span not found');
		const range = document.createRange();
		range.selectNodeContents(span);
		const selection = window.getSelection()!;
		selection.removeAllRanges();
		selection.addRange(range);
		span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
	});
	await expect(page.locator('[data-testid=annotation-item]')).toHaveCount(1);
	await expect(page.locator('[data-testid=annotation-highlight]').first()).toBeVisible();
	await page.getByTestId('annotation-comment').first().fill('persists across reload');
	await page.getByTestId('annotation-comment').first().press('Tab');
	await page.reload({ waitUntil: 'networkidle' });
	await expect(page.getByTestId('annotation-pages')).toBeVisible();
	await expect(page.locator('[data-testid=annotation-item]')).toHaveCount(1);
	await expect(page.getByTestId('annotation-comment').first()).toHaveValue(
		'persists across reload'
	);

	// (6) capture DOI
	await page.goto('/library');
	await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
	await page.getByTestId('capture-input').fill('10.1038/nature12376');
	await page.getByTestId('capture-submit').click();
	await expect(page.getByTestId('capture-preview')).toBeVisible();
	await page.getByTestId('capture-save').click();
	await page.getByTestId('search-input').fill('');
	await expect(page.locator('[data-testid=reference-row]')).toHaveCount(3);

	// (7) export bibtex via the Import / Export drawer
	await page.getByTestId('import-export-open').click();
	await expect(page.getByTestId('import-export-drawer')).toBeVisible();
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByTestId('export-bibtex').click()
	]);
	expect(download.suggestedFilename()).toBe('pergamum-export.bib');
	await page.getByTestId('import-export-close').click();
	await expect(page.getByTestId('import-export-drawer')).toBeHidden();

	// (7dismiss) extension card dismisses and stays dismissed (localStorage)
	await page.getByTestId('ext-dismiss').click();
	await expect(page.getByTestId('ext-dismiss')).toBeHidden();
	await page.reload({ waitUntil: 'networkidle' });
	await expect(page.getByTestId('ext-dismiss')).toBeHidden();

	// (7a) edit via the pencil icon opens the drawer in place (no navigation)
	await page.locator('[data-testid=reference-row] [data-testid=row-edit]').first().click();
	await expect(page.getByTestId('edit-drawer')).toBeVisible();
	await expect(page).toHaveURL(/\/library/);
	await page.getByTestId('editor-title').fill('Drawer edit');
	await page.getByTestId('drawer-save').click();
	await expect(page.getByTestId('edit-drawer')).toBeHidden();
	await expect(page).toHaveURL(/\/library/);
	await expect(page.locator('[data-testid=reference-row]').first()).toContainText('Drawer edit');

	// (7b) pagination info + per-row delete from the library list
	await expect(page.getByTestId('pagination-info')).toContainText('1–3 of 3');
	page.on('dialog', (dialog) => void dialog.accept());
	await page.locator('[data-testid=reference-row] [data-testid=row-delete]').first().click();
	await expect(page.locator('[data-testid=reference-row]')).toHaveCount(2);
	await expect(page.getByTestId('pagination-info')).toContainText('1–2 of 2');

	// (8) cleanup: delete each reference via API, reusing session cookie
	const ids = await page.evaluate(
		() =>
			Array.from(document.querySelectorAll('[data-testid=reference-row]'))
				.map((el) => el.getAttribute('data-id'))
				.filter(Boolean) as string[]
	);
	for (const id of ids) {
		await page.request.delete(`/api/references/${id}`);
	}
	// Note: the user row cannot be deleted via API; left in dev DB.
});
