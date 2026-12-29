export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    // Handshake so web pages (e.g. the library page) can offer an install
    // card only when the extension is actually present.
    document.documentElement.dataset.pergamumExtension = '1';
    window.dispatchEvent(new CustomEvent('pergamum-extension-ready'));
    interface ExtractResult {
      identifier: string | null;
      identifiers: string[];
      title: string | null;
      authors: string[];
      pdfUrl: string | null;
    }
    const meta = (name: string) =>
      (document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null)?.content ?? null;
    const identifiers: string[] = [];
    const citationDoi = meta('citation_doi');
    if (citationDoi) identifiers.push(citationDoi);
    const arxiv = meta('citation_arXiv_id') ?? meta('citation_arxiv_id');
    if (arxiv) identifiers.push('arxiv:' + arxiv);
    const src = location.href;
    const doiMatch = src.match(/doi\.org\/(10\.\d{4,}\/\S+)/i);
    if (doiMatch) identifiers.push(doiMatch[1]);
    const arxivAbs = src.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
    if (arxivAbs) identifiers.push('arxiv:' + arxivAbs[1]);
    const extract = (): ExtractResult => ({
      identifier: identifiers[0] ?? null,
      identifiers,
      title: meta('citation_title'),
      authors: Array.from(
        document.querySelectorAll<HTMLMetaElement>('meta[name="citation_author"]')
      ).map((e) => e.content),
      pdfUrl: meta('citation_pdf_url')
    });
    browser.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'extract') {
        return Promise.resolve(extract());
      }
    });
  }
});
