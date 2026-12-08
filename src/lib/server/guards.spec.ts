import { describe, expect, it } from 'vitest';
import { requireMember, requireOwner, requireTenant } from './guards';

const user = { id: 'u1', name: 'Pat', email: 'pat@example.test' } as App.Locals['user'];
const as = (role: 'owner' | 'admin' | 'stylist') => ({
	user,
	membership: { companyId: 'c1', role, staffId: role === 'stylist' ? 's1' : null }
});
const status = (run: () => unknown) => {
	try {
		run();
		return 200;
	} catch (thrown) {
		return (thrown as { status: number }).status;
	}
};

describe('route guards', () => {
	it('lets every member through requireMember, with their staff record', () => {
		expect(requireMember(as('stylist'))).toMatchObject({ role: 'stylist', staffId: 's1' });
		expect(status(() => requireMember({ user, membership: undefined }))).toBe(401);
	});

	it('refuses stylists everything that needs an owner or admin', () => {
		expect(status(() => requireTenant(as('stylist')))).toBe(403);
		expect(status(() => requireOwner(as('stylist')))).toBe(403);
		expect(status(() => requireTenant(as('admin')))).toBe(200);
		expect(status(() => requireOwner(as('admin')))).toBe(403);
		expect(status(() => requireOwner(as('owner')))).toBe(200);
	});
});
