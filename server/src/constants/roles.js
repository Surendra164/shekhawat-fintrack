export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  USER: 'USER'
});

export const ACCOUNT_STATUSES = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE'
});

export const SINGLETON_ROLES = Object.freeze([ROLES.ADMIN, ROLES.MANAGER]);
