/**
 * Server-side PDF snapshoting: download a reference's PDF from its URL or
 * DOI and store it as an attachment. This is the fallback path — the
 * browser extension uploads PDFs it fetched in the user's own (often
 * institutionally authenticated) browser session, which usually works
 * where a bare server fetch hits a paywall.
 *
 * SSRF guard: only public http(s) hosts are fetched. Hostnames are
 * resolved and every resolved address must be public; redirects are
 * followed manually so each hop is re-validated. Responses are capped
 * and must carry the %PDF- magic header.
 */
import { lookup } from 'node:dns/promises';
import { and, eq } from 'drizzle-orm';
import { db } from '../db.js';
import { reference } from '../db/schema.js';
import {
	AttachmentTooLargeError,
	AttachmentTypeNotAllowedError,
	ReferenceNotFoundError,
	uploadAttachment
} from './attachments.js';

export const MAX_PDF_BYTES = 50 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;

export class PdfFetchError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PdfFetchError';
	}
}

function isPrivateIpv4(ip: string): boolean {
	const parts = ip.split('.').map(Number);
	if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
	const [a, b] = parts as [number, number];
	return (
		a === 10 ||
		a === 127 ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 169 && b === 254) ||
		a === 0
	);
}

function isPrivateIp(ip: string): boolean {
	const lower = ip.toLowerCase();
	if (lower.includes(':')) {
		return (
			lower === '::1' ||
			lower === '::' ||
			lower.startsWith('fc') ||
			lower.startsWith('fd') ||
			lower.startsWith('fe8') ||
			lower.startsWith('fe9') ||
			lower.startsWith('fea') ||
			lower.startsWith('feb') ||
			(lower.startsWith('::ffff:') && isPrivateIpv4(lower.slice(7)))
		);
	}
	return isPrivateIpv4(ip);
}

export function isPdfBytes(data: Uint8Array): boolean {
	// %PDF- may follow a few bytes of junk in real-world files.
	const head = new TextDecoder('latin1').decode(data.subarray(0, 1024));
	return head.includes('%PDF-');
}

async function assertPublicUrl(raw: string): Promise<URL> {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new PdfFetchError(`invalid PDF URL: ${raw}`);
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new PdfFetchError('only http(s) PDF URLs are allowed');
	}
	const host = url.hostname.toLowerCase();
	if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
		throw new PdfFetchError('private hosts are not fetchable');
	}
	// IP literals are checked directly; hostnames must resolve only to
	// public addresses (blocks DNS-rebinding to the cluster/internal net).
	const isLiteral = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':');
	if (isLiteral) {
		if (isPrivateIp(host)) throw new PdfFetchError('private hosts are not fetchable');
		return url;
	}
	let addresses: { address: string }[];
	try {
		addresses = await lookup(host, { all: true, verbatim: true });
	} catch {
		throw new PdfFetchError(`could not resolve ${host}`);
	}
	if (addresses.length === 0 || addresses.some((a) => isPrivateIp(a.address))) {
		throw new PdfFetchError('host resolves to a private address');
	}
	return url;
}

async function fetchOnce(startUrl: string): Promise<Uint8Array> {
	let current = startUrl;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const url = await assertPublicUrl(current);
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
		let res: Response;
		try {
			res = await fetch(url, { redirect: 'manual', signal: controller.signal });
		} catch {
			throw new PdfFetchError(`PDF fetch failed for ${url.host}`);
		} finally {
			clearTimeout(timer);
		}
		if (res.status >= 300 && res.status < 400) {
			const location = res.headers.get('location');
			if (!location || hop === MAX_REDIRECTS) {
				throw new PdfFetchError('too many or invalid redirects');
			}
			current = new URL(location, url).toString();
			continue;
		}
		if (!res.ok) throw new PdfFetchError(`PDF fetch returned HTTP ${res.status}`);
		const declared = Number(res.headers.get('content-length') ?? 0);
		if (declared > MAX_PDF_BYTES) throw new PdfFetchError('PDF exceeds the 50 MB limit');
		const data = new Uint8Array(await res.arrayBuffer());
		if (data.byteLength > MAX_PDF_BYTES) throw new PdfFetchError('PDF exceeds the 50 MB limit');
		if (!isPdfBytes(data)) throw new PdfFetchError('response was not a PDF');
		return data;
	}
	throw new PdfFetchError('too many redirects');
}

function filenameFor(url: string, citationKey: string): string {
	try {
		const base = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
		const decoded = decodeURIComponent(base);
		if (decoded.toLowerCase().endsWith('.pdf')) return decoded;
	} catch {
		// fall through to the citation-key name
	}
	return `${citationKey.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
}

export async function fetchReferencePdf(
	libraryId: string,
	referenceId: string,
	explicitUrl?: string
) {
	const [ref] = await db
		.select({
			id: reference.id,
			url: reference.url,
			doi: reference.doi,
			citationKey: reference.citationKey
		})
		.from(reference)
		.where(and(eq(reference.id, referenceId), eq(reference.libraryId, libraryId)));
	if (!ref) throw new ReferenceNotFoundError();

	const candidates: string[] = [];
	if (explicitUrl) candidates.push(explicitUrl);
	if (ref.url) {
		candidates.push(ref.url);
		// arxiv.org/abs/<id> is an HTML page; the PDF lives at /pdf/<id>.
		const abs = ref.url.match(/arxiv\.org\/abs\/([^\s?#]+)/i);
		if (abs) candidates.push(`https://arxiv.org/pdf/${abs[1]}`);
	}
	if (ref.doi) {
		const arxivDoi = ref.doi.match(/^10\.48550\/arxiv\.([^\s]+)$/i);
		if (arxivDoi) candidates.push(`https://arxiv.org/pdf/${arxivDoi[1]}`);
		else candidates.push(`https://doi.org/${ref.doi}`);
	}
	const unique = [...new Set(candidates)];

	let lastError: unknown;
	for (const candidate of unique) {
		try {
			const data = await fetchOnce(candidate);
			return await uploadAttachment(libraryId, referenceId, {
				filename: filenameFor(candidate, ref.citationKey),
				mimeType: 'application/pdf',
				data
			});
		} catch (err) {
			// A configured attachment limit is not a fetch failure: surface it
			// directly instead of masking it as "could not fetch".
			if (err instanceof AttachmentTooLargeError || err instanceof AttachmentTypeNotAllowedError) {
				throw new PdfFetchError(err.message);
			}
			lastError = err;
		}
	}
	throw lastError instanceof PdfFetchError
		? lastError
		: new PdfFetchError('could not fetch a PDF for this reference');
}
