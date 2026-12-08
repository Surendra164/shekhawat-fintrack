import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ROLE_NAVIGATION, ROLES, roleCanAccessPath } from '../../client/src/constants/roles.js';

test('AI dashboard navigation follows each role and excludes manager summary from employee navigation', () => {
  const linksFor = (role) => ROLE_NAVIGATION[role].flatMap((section) => section.items.map(({ to }) => to));
  assert.ok(linksFor(ROLES.USER).includes('/employee/ai-expense-estimator'));
  assert.ok(linksFor(ROLES.USER).includes('/employee/ai-expense-insights'));
  assert.equal(linksFor(ROLES.USER).includes('/manager/ai-summary'), false);

  assert.ok(linksFor(ROLES.MANAGER).includes('/employee/ai-expense-insights'));
  assert.ok(linksFor(ROLES.MANAGER).includes('/manager/ai-summary'));
  assert.ok(linksFor(ROLES.MANAGER).includes('/manager/review-queue'));

  assert.ok(linksFor(ROLES.ADMIN).includes('/employee/ai-expense-insights'));
  assert.ok(linksFor(ROLES.ADMIN).includes('/admin/ai-summary'));
  assert.ok(linksFor(ROLES.ADMIN).includes('/admin/reports'));
});

test('AI summary routes remain nested under their existing authenticated role guards', async () => {
  const routes = await readFile(new URL('../../client/src/routes/AppRoutes.jsx', import.meta.url), 'utf8');
  const adminRoutes = routes.match(/allowedRoles=\{\[ROLES\.ADMIN\]\}[\s\S]*?<\/Route>/)?.[0] || '';
  const managerRoutes = routes.match(/allowedRoles=\{\[ROLES\.MANAGER\]\}[\s\S]*?<\/Route>/)?.[0] || '';
  assert.match(adminRoutes, /path="admin\/ai-summary"/);
  assert.match(managerRoutes, /path="manager\/ai-summary"/);
  assert.equal(roleCanAccessPath(ROLES.ADMIN, '/admin/ai-summary'), true);
  assert.equal(roleCanAccessPath(ROLES.MANAGER, '/manager/ai-summary'), true);
  assert.equal(roleCanAccessPath(ROLES.USER, '/manager/ai-summary'), false);
  assert.equal(roleCanAccessPath(ROLES.USER, '/admin/ai-summary'), false);
});
