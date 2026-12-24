export function detectIdentifier(text: string): string | null {
  const t = text.trim();
  const doi = t.match(/10\.\d{4,}\/\S+/);
  if (doi) return doi[0].replace(/[.,;]+$/, '');
  const arxiv = t.match(/arXiv:(\d{4}\.\d{4,5})/i) || t.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
  if (arxiv) return 'arxiv:' + arxiv[1];
  const isbn = t.match(/ISBN[-\s]?1[03]?[:\s-]*(\d[\d-]{8,}\d)/i);
  if (isbn) return 'isbn:' + isbn[1].replace(/-/g, '');
  return null;
}
