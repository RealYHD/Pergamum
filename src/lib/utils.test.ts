import { describe, expect, it } from 'vitest';
import { cn } from './utils.js';

describe('cn', () => {
	it('merges class names and drops falsy values', () => {
		expect(cn('a', undefined, null, 'c')).toBe('a c');
	});

	it('lets later Tailwind classes win over conflicting earlier ones', () => {
		expect(cn('p-2', 'p-4')).toBe('p-4');
	});
});
