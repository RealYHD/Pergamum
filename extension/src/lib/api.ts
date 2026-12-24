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
export async function uploadAttachment(serverUrl: string, token: string, id: string, file: Blob) {
  const fd = new FormData();
  fd.append('file', file, 'paper.pdf');
  const r = await fetch(`${serverUrl}/api/references/${id}/attachments`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` }, body: fd });
  if (!r.ok) throw new Error('upload failed ' + r.status);
  return r.json();
}
