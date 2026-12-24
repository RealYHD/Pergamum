/**
 * Attachment storage abstraction (plan D6: local filesystem for dev,
 * B2/PVC later — the interface stays the same).
 *
 * Blobs are keyed by `storageKey`. Content-hash dedupe policy lives with the
 * caller (attachment rows carry contentHash + storageKey; see
 * `storageKeyFor` below).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface AttachmentStorage {
	put(key: string, data: Uint8Array): Promise<void>;
	get(key: string): Promise<Uint8Array<ArrayBuffer> | null>;
	delete(key: string): Promise<void>;
	exists(key: string): Promise<boolean>;
}

/** sha256 hex digest of a blob — the dedupe key. */
export function sha256Hex(data: Uint8Array): string {
	return createHash('sha256').update(data).digest('hex');
}

const STORAGE_ROOT = process.env.ATTACHMENT_DIR ?? path.resolve('data/attachments');

class LocalFsStorage implements AttachmentStorage {
	private readonly root: string;

	constructor(root: string) {
		this.root = path.resolve(root);
	}

	private resolve(key: string): string {
		// Keys are relative; block absolute paths and traversal out of the root.
		const file = path.resolve(this.root, key);
		if (file !== this.root && !file.startsWith(this.root + path.sep)) {
			throw new Error(`invalid storage key: ${key}`);
		}
		return file;
	}

	async put(key: string, data: Uint8Array): Promise<void> {
		const file = this.resolve(key);
		await mkdir(path.dirname(file), { recursive: true });
		await writeFile(file, data);
	}

	async get(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
		try {
			// Copy through Uint8Array: readFile's Buffer type doesn't narrow to
			// Uint8Array<ArrayBuffer> for the Response BodyInit use case.
			return new Uint8Array(await readFile(this.resolve(key)));
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
			throw err;
		}
	}

	async delete(key: string): Promise<void> {
		await rm(this.resolve(key), { force: true });
	}

	async exists(key: string): Promise<boolean> {
		try {
			await stat(this.resolve(key));
			return true;
		} catch {
			return false;
		}
	}
}

let storage: AttachmentStorage | null = null;

export function getStorage(): AttachmentStorage {
	return (storage ??= new LocalFsStorage(STORAGE_ROOT));
}

/**
 * storageKey for a content-hashed blob: `<hash>/<sanitized filename>`.
 * Identical content from different references collapses onto one blob.
 */
export function storageKeyFor(contentHash: string, filename: string): string {
	const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'file';
	return `${contentHash}/${safe}`;
}
