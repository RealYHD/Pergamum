import { browser } from 'wxt/browser';
import { getSettings, saveSettings } from '../../lib/settings';
import {
	lookup,
	createReference,
	uploadAttachment,
	listTags,
	createTag,
	listCollections,
	addToCollection
} from '../../lib/api';
import { detectIdentifier } from '../../lib/identifiers';
import { fetchFirstPdf, pdfCandidates } from '../../lib/pdf';

interface ExtractResult {
	identifier: string | null;
	title: string | null;
	authors: string[];
	pdfUrl: string | null;
}

interface LookupDraft {
	citationKey?: string;
	title?: string | null;
	authors?: string[];
	year?: number | null;
	doi?: string | null;
	url?: string | null;
	[junk: string]: unknown;
}

function byId(id: string): HTMLElement {
	const el = document.getElementById(id);
	if (!el) throw new Error(`popup element missing: ${id}`);
	return el;
}

function inputValue(id: string): string {
	return (byId(id) as HTMLInputElement).value;
}

function setStatus(message: string): void {
	byId('status').textContent = message;
}

let currentDraft: LookupDraft | null = null;
let currentPdfUrl: string | null = null;
let currentIdentifier: string | null = null;

function setView(mode: 'setup' | 'capture', host = ''): void {
	(byId('setupView') as HTMLElement).hidden = mode !== 'setup';
	(byId('captureView') as HTMLElement).hidden = mode !== 'capture';
	if (mode === 'capture') byId('hostLabel').textContent = host;
}

function normalizeHost(raw: string): string {
	const trimmed = raw.trim().replace(/\/+$/, '');
	if (!trimmed) return '';
	return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Device-style connect: start a challenge, open the approve tab, poll. */
const PENDING_KEY = 'pendingDevice';

/** Poll until approved; persists across popup reopen (Edge closes the popup
 *  when the approve tab takes focus, killing an in-popup-only loop). */
async function pollForApproval(host: string, code: string): Promise<void> {
	for (let attempt = 0; attempt < 300; attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 2000));
		const poll = await fetch(`${host}/api/extension/device/poll?code=${encodeURIComponent(code)}`);
		if (!poll.ok) continue;
		const result = (await poll.json()) as { status?: string; pat?: string };
		if (result.status === 'approved' && result.pat) {
			await saveSettings(host, result.pat);
			await browser.storage.local.remove(PENDING_KEY);
			setView('capture', host);
			setStatus('connected');
			return;
		}
	}
	await browser.storage.local.remove(PENDING_KEY);
	setStatus('connection timed out — try again');
}

async function connect(host: string): Promise<void> {
	setStatus('starting connection…');
	const start = await fetch(`${host}/api/extension/device/start`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' }
	});
	if (!start.ok) throw new Error(`connect start failed: HTTP ${start.status}`);
	const { code, verificationUrl } = (await start.json()) as { code: string; verificationUrl: string };
	await browser.tabs.create({ url: verificationUrl });
	await browser.storage.local.set({ [PENDING_KEY]: { code, host } });
	setStatus('approve the request in the opened tab…');
	await pollForApproval(host, code);
}

void (async () => {
	const settings = await getSettings();
	(byId('serverUrl') as HTMLInputElement).value = settings.serverUrl;
	(byId('token') as HTMLInputElement).value = settings.apiToken;
	const pending = (await browser.storage.local.get(PENDING_KEY))[PENDING_KEY] as
		| { code: string; host: string }
		| undefined;
	if (pending) {
		setView('setup');
		setStatus('approve the request in the opened tab…');
		void pollForApproval(pending.host, pending.code);
	} else if (settings.serverUrl && settings.apiToken) {
		setView('capture', settings.serverUrl);
		void loadCollections(settings.serverUrl, settings.apiToken).catch(() => {});
		void runCapture();
	} else setView('setup');
})();

byId('connect').addEventListener('click', async () => {
	const host = normalizeHost(inputValue('serverUrl'));
	if (!host) {
		setStatus('enter the Pergamum host first');
		return;
	}
	(byId('serverUrl') as HTMLInputElement).value = host;
	try {
		await connect(host);
	} catch (err) {
		setStatus(err instanceof Error ? err.message : 'connect failed');
	}
});

/** Mirror the web capture key: sanitized seed + year when lookup has none. */
function fallbackKey(draft: LookupDraft, identifier: string | null): string {
	const seed = (draft.doi ?? draft.url ?? identifier ?? 'pergamum') as string;
	return `${seed.toLowerCase().replace(/[^a-z0-9]/g, '')}${draft.year ?? ''}`;
}

byId('saveSettings').addEventListener('click', async () => {
	await saveSettings(inputValue('serverUrl'), inputValue('token'));
	setStatus('settings saved');
});

async function extractFromActiveTab(): Promise<ExtractResult | null> {
	const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
	if (tab?.id === undefined) return null;
	try {
		const reply = (await browser.tabs.sendMessage(tab.id, { type: 'extract' })) as
			| ExtractResult
			| undefined;
		return reply ?? null;
	} catch {
		// Content script not injected on this page (e.g. browser-internal URLs).
		return null;
	}
}

const LAST_COLLECTION_KEY = 'lastCollection';
let tagNames: string[] = [];
let collections: { id: string; name: string }[] = [];

function renderTags(): void {
	const host = byId('tagChips');
	host.textContent = '';
	for (const name of tagNames) {
		const chip = document.createElement('span');
		chip.style.cssText =
			'display:inline-block;margin:2px;padding:1px 6px;border:1px solid #999;border-radius:8px;font-size:11px';
		chip.textContent = name;
		const x = document.createElement('span');
		x.textContent = ' ×';
		x.style.cursor = 'pointer';
		x.addEventListener('click', () => {
			tagNames = tagNames.filter((t) => t !== name);
			renderTags();
		});
		chip.appendChild(x);
		host.appendChild(chip);
	}
}

function addTag(raw: string): void {
	const name = raw.trim().replace(/,+$/, '');
	if (name && !tagNames.includes(name)) {
		tagNames.push(name);
		renderTags();
	}
	(byId('tagInput') as HTMLInputElement).value = '';
}

async function loadCollections(host: string, token: string): Promise<void> {
	collections = (await listCollections(host, token)).collections;
	const select = byId('collectionSelect') as HTMLSelectElement;
	select.textContent = '';
	const none = document.createElement('option');
	none.value = '';
	none.textContent = '(no collection)';
	select.appendChild(none);
	for (const c of collections) {
		const opt = document.createElement('option');
		opt.value = c.id;
		opt.textContent = c.name;
		select.appendChild(opt);
	}
	const stored = (await browser.storage.local.get(LAST_COLLECTION_KEY))[LAST_COLLECTION_KEY] as
		| string
		| undefined;
	select.value = collections.some((c) => c.id === stored) ? (stored as string) : '';
}

/** Capture stage: extract + lookup + preview. Save stage is separate. */
async function runCapture(): Promise<void> {
	setStatus('capturing…');
	const extracted = await extractFromActiveTab();
	const identifier = extracted?.identifier ?? detectIdentifier(window.location.href);
	if (!identifier) {
		setStatus('no DOI/arXiv/ISBN detected on this page');
		return;
	}
	const settings = await getSettings();
	if (!settings.serverUrl || !settings.apiToken) {
		setStatus('set server URL and token first');
		return;
	}
	currentIdentifier = identifier;
	try {
		setStatus('looking up…');
		const result = await lookup(settings.serverUrl, settings.apiToken, identifier);
		currentDraft = (result.draft ?? result) as LookupDraft;
		currentPdfUrl = extracted?.pdfUrl ?? null;
		byId('preview').textContent = [
			currentDraft.title,
			(currentDraft.authors ?? []).join(', '),
			currentDraft.year ?? '',
			currentDraft.doi ?? ''
		]
			.filter((part) => part !== '')
			.join(' — ');
		setStatus('captured — add tags/collection and save');
	} catch (err) {
		setStatus(err instanceof Error ? err.message : 'lookup failed');
	}
}

byId('capture').addEventListener('click', () => void runCapture());

byId('tagInput').addEventListener('keydown', (e: Event) => {
	const key = (e as KeyboardEvent).key;
	if (key === 'Enter' || key === ',') {
		e.preventDefault();
		addTag(inputValue('tagInput'));
	}
});

byId('save').addEventListener('click', async () => {
	const settings = await getSettings();
	if (!settings.serverUrl || !settings.apiToken) return;
	if (!currentDraft) {
		setStatus('nothing captured yet');
		return;
	}
	try {
		setStatus('saving…');
		const existing = (await listTags(settings.serverUrl, settings.apiToken)).tags;
		const tagIds: string[] = [];
		for (const name of tagNames) {
			const hit = existing.find((t) => t.name.toLowerCase() === name.toLowerCase());
			tagIds.push(hit ? hit.id : (await createTag(settings.serverUrl, settings.apiToken, name)).id);
		}
		const created = (await createReference(settings.serverUrl, settings.apiToken, {
			...currentDraft,
			citationKey: currentDraft.citationKey ?? fallbackKey(currentDraft, currentIdentifier),
			tagIds
		})) as { id: string; citationKey?: string };
		const collectionId = (byId('collectionSelect') as HTMLSelectElement).value;
		if (collectionId) {
			await addToCollection(settings.serverUrl, settings.apiToken, collectionId, created.id);
			await browser.storage.local.set({ [LAST_COLLECTION_KEY]: collectionId });
		}
		// Fetch the PDF in this browser (institutional cookies included),
		// then upload the bytes. A failed fetch must not lose the save.
		const pdf = await fetchFirstPdf(
			pdfCandidates({
				pdfUrl: currentPdfUrl,
				url: currentDraft.url ?? null,
				doi: currentDraft.doi ?? null,
				identifier: currentIdentifier
			})
		);
		if (pdf) {
			setStatus('uploading PDF…');
			await uploadAttachment(settings.serverUrl, settings.apiToken, created.id, pdf.blob, pdf.filename);
			setStatus(`saved ${created.citationKey ?? created.id} (PDF attached)`);
		} else {
			setStatus(`saved ${created.citationKey ?? created.id} (PDF not fetched)`);
		}
		tagNames = [];
		renderTags();
		currentDraft = null;
		currentPdfUrl = null;
	} catch (err) {
		setStatus(err instanceof Error ? err.message : 'save failed');
	}
});