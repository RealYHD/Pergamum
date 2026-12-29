export async function lookup(serverUrl: string, token: string, identifier: string) {
  const r = await fetch(`${serverUrl}/api/lookup`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier }) });
  if (!r.ok) throw new Error('lookup failed ' + r.status);
  return r.json();
}
export async function createReference(serverUrl: string, token: string, ref: any) {
  const r = await fetch(`${serverUrl}/api/references`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(ref) });
  if (!r.ok) throw new Error('create failed ' + r.status);
  return r.json();
}
export async function uploadAttachment(serverUrl: string, token: string, id: string, file: Blob, filename = 'paper.pdf') {
  // JSON base64: SvelteKit's CSRF guard forbids cross-site multipart POSTs.
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  const r = await fetch(`${serverUrl}/api/references/${id}/attachments`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ filename, mimeType: file.type || null, dataBase64: btoa(binary) }) });
  if (!r.ok) throw new Error('upload failed ' + r.status);
  return r.json();
}
