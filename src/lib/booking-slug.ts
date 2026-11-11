/** A booking address: 3 to 40 lowercase letters, digits and hyphens, not starting or ending with a hyphen. */
export const BOOKING_SLUG = /^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/;

/** A suggested booking address from the company name, such as "glow-studio" for "Glow Studio". */
export function suggestSlug(name: string): string {
	const slug = name
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/g, '');
	return BOOKING_SLUG.test(slug) ? slug : '';
}
