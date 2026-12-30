/**
 * Instance-admin check (Phase 2).
 *
 * PERGAMUM_ADMIN_EMAILS is a comma-separated allowlist of email addresses
 * with instance-wide privileges (e.g. user administration). Unset or empty
 * means no admins: nothing is privileged by default.
 */
export function isAdmin(email: string | null | undefined): boolean {
	if (!email) return false;
	const configured = process.env.PERGAMUM_ADMIN_EMAILS ?? '';
	const admins = configured
		.split(',')
		.map((entry) => entry.trim().toLowerCase())
		.filter(Boolean);
	if (admins.length === 0) return false;
	return admins.includes(email.trim().toLowerCase());
}
