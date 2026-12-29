/** Browser-side PDF capture helpers.
 *
 * The extension downloads PDFs in the user's own browser session (cookies
 * included, so institutional access works), validates the %PDF- magic
 * header, and uploads the bytes to Pergamum — instead of the server
 * fetching a paywalled URL anonymously.
 */
export const MAX_PDF_BYTES = 50 * 1024 * 1024;

export function isPdfBytes(data: Uint8Array): boolean {
	const head = new TextDecoder('latin1').decode(data.subarray(0, 1024));
	return head.includes('%PDF-');
}

export function filenameForPdfUrl(url: string, fallback = 'paper.pdf'): string {
	try {
		const base = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
		const decoded = decodeURIComponent(base);
		if (decoded.toLowerCase().endsWith('.pdf')) return decoded;
	} catch {
		// fall through
	}
	return fallback;
}

/** Candidate PDF URLs, best first, deduplicated. */
export function pdfCandidates(opts: {
	pdfUrl?: string | null;
	url?: string | null;
	doi?: string | null;
	identifier?: string | null;
}): string[] {
	const out: string[] = [];
	const push = (u?: string | null) => {
		if (u && /^https?:\/\//i.test(u) && !out.includes(u)) out.push(u);
	};
	push(opts.pdfUrl);
	if (opts.url && /\.pdf(\?|$)/i.test(opts.url)) push(opts.url);
	const arxiv = opts.identifier?.match(/^arxiv:([^\s]+)$/i)?.[1];
	if (arxiv) push(`https://arxiv.org/pdf/${arxiv}`);
	if (opts.doi) push(`https://doi.org/${opts.doi}`);
	return out;
}

export interface FetchedPdf {
	blob: Blob;
	filename: string;
	url: string;
}

/** Fetch one candidate in the user's browser session. Null on any failure
 *  (non-2xx, oversized, or not actually a PDF — e.g. a landing page). */
export async function fetchPdfFromBrowser(url: string): Promise<FetchedPdf | null> {
	try {
		const res = await fetch(url, { credentials: 'include', redirect: 'follow' });
		if (!res.ok) return null;
		const declared = Number(res.headers.get('content-length') ?? 0);
		if (declared > MAX_PDF_BYTES) return null;
		const data = new Uint8Array(await res.arrayBuffer());
		if (data.byteLength > MAX_PDF_BYTES || !isPdfBytes(data)) return null;
		return {
			blob: new Blob([data], { type: 'application/pdf' }),
			filename: filenameForPdfUrl(url),
			url
		};
	} catch {
		return null;
	}
}

/** Try candidates in order; first valid PDF wins. */
export async function fetchFirstPdf(
	candidates: string[]
): Promise<FetchedPdf | null> {
	for (const url of candidates) {
		const hit = await fetchPdfFromBrowser(url);
		if (hit) return hit;
	}
	return null;
}
