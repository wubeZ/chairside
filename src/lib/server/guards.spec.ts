import { describe, expect, it } from 'vitest';
import { activeScope, canManageStaff, canSeeAppointment, canUseLocation } from './access';
import { requireAdmin, requireManager, requireMember, requireOwner } from './guards';

const user = { id: 'u1', name: 'Pat', email: 'pat@example.test' } as App.Locals['user'];
const as = (role: 'owner' | 'admin' | 'stylist' | 'manager') => ({
	user,
	membership: {
		companyId: 'c1',
		role,
		staffId: role === 'stylist' ? 's1' : null,
		locationIds: role === 'manager' ? ['l1'] : null
	}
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

	it('lets managers through requireManager only', () => {
		expect(requireManager(as('manager'))).toMatchObject({ role: 'manager', locationIds: ['l1'] });
		expect(status(() => requireManager(as('stylist')))).toBe(403);
		expect(status(() => requireAdmin(as('manager')))).toBe(403);
		expect(status(() => requireOwner(as('manager')))).toBe(403);
		expect(status(() => requireManager(as('admin')))).toBe(200);
	});

	it('refuses stylists everything that needs an owner or admin', () => {
		expect(status(() => requireAdmin(as('stylist')))).toBe(403);
		expect(status(() => requireOwner(as('stylist')))).toBe(403);
		expect(status(() => requireAdmin(as('admin')))).toBe(200);
		expect(status(() => requireOwner(as('admin')))).toBe(403);
		expect(status(() => requireOwner(as('owner')))).toBe(200);
	});
});

describe('a manager’s locations', () => {
	const manager = { companyId: 'c1', role: 'manager' as const, staffId: null, locationIds: ['l1'] };
	const admin = { companyId: 'c1', role: 'admin' as const, staffId: null, locationIds: null };

	it('keeps a manager to their own locations, and never all of them', () => {
		expect(canUseLocation(manager, 'l1')).toBe(true);
		expect(canUseLocation(manager, 'l2')).toBe(false);
		expect(activeScope(manager, 'l1')).toBe('l1');
		expect(status(() => activeScope(manager, 'l2'))).toBe(404);
		expect(status(() => activeScope(manager, 'all'))).toBe(403);
		expect(activeScope(admin, 'all')).toBeNull();
		expect(activeScope(admin, 'l2')).toBe('l2');
	});

	it('shows a manager the appointments and staff at their locations', () => {
		expect(canSeeAppointment(manager, { staffId: 's1', locationId: 'l1' })).toBe(true);
		expect(canSeeAppointment(manager, { staffId: 's1', locationId: 'l2' })).toBe(false);
		expect(canManageStaff(manager, ['l2', 'l1'])).toBe(true);
		expect(canManageStaff(manager, ['l2'])).toBe(false);
		// Someone not placed anywhere yet, such as a stylist the manager has just added.
		expect(canManageStaff(manager, [])).toBe(true);
	});
});
