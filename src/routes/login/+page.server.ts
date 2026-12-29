import { isSignupClosed } from '#lib/auth.js';

export function load() {
	return { allowSignup: !isSignupClosed() };
}
