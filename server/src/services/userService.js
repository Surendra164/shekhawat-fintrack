import User from '../models/User.js';
import { ACCOUNT_STATUSES, ROLES } from '../constants/roles.js';
import { httpError } from '../utils/httpError.js';
import { hashPassword } from '../utils/password.js';
import { toSafeUser } from '../utils/safeUser.js';
import { containsText } from '../utils/searchText.js';

async function getEmployee(id) {
  const user = await User.findOne({ _id: id, deletedAt: { $exists: false } });
  if (!user) throw httpError(404, 'Employee not found.');
  return user;
}

export async function createEmployee(data) {
  const password = await hashPassword(data.password);
  const user = await User.create({ ...data, password });
  return toSafeUser(user);
}

export async function listEmployees(query) {
  const filter = { deletedAt: { $exists: false } };
  if (query.name) filter.fullName = containsText(query.name);
  if (query.email) filter.email = containsText(query.email);
  if (query.department) filter.department = containsText(query.department);
  if (query.role) filter.role = query.role;
  if (query.search) {
    const term = containsText(query.search);
    filter.$or = [{ fullName: term }, { email: term }, { department: term }];
  }

  const skip = (query.page - 1) * query.limit;
  const [employees, totalItems] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
    User.countDocuments(filter)
  ]);

  return {
    employees: employees.map(toSafeUser),
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit)
    }
  };
}

export async function getEmployeeById(id) {
  return toSafeUser(await getEmployee(id));
}

export async function updateEmployeeProfile(id, updates) {
  const user = await User.findOneAndUpdate(
    { _id: id, deletedAt: { $exists: false } },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!user) throw httpError(404, 'Employee not found.');
  return toSafeUser(user);
}

export async function updateEmployeeStatus(id, status, actorId) {
  const employee = await getEmployee(id);
  if (employee._id.toString() === actorId && status === ACCOUNT_STATUSES.INACTIVE) {
    throw httpError(400, 'You cannot deactivate your own account.');
  }
  if (employee.status === status) return toSafeUser(employee);

  if (status === ACCOUNT_STATUSES.INACTIVE && employee.role === ROLES.ADMIN) {
    const activeAdmins = await User.countDocuments({
      role: ROLES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
      deletedAt: { $exists: false }
    });
    if (activeAdmins <= 1) throw httpError(409, 'The only active Admin account cannot be deactivated.');
  }

  if (status === ACCOUNT_STATUSES.INACTIVE && employee.role === ROLES.MANAGER) {
    const activeManagers = await User.countDocuments({
      role: ROLES.MANAGER,
      status: ACCOUNT_STATUSES.ACTIVE,
      deletedAt: { $exists: false }
    });
    if (activeManagers <= 1) throw httpError(409, 'The only active Manager account cannot be deactivated.');
  }

  const updated = await User.findOneAndUpdate(
    { _id: id, deletedAt: { $exists: false } },
    { $set: { status }, $inc: { tokenVersion: 1 } },
    { new: true, runValidators: true }
  );
  if (!updated) throw httpError(404, 'Employee not found.');
  return toSafeUser(updated);
}

export async function softDeleteEmployee(id, actorId) {
  const employee = await getEmployee(id);
  if (employee._id.toString() === actorId) throw httpError(400, 'You cannot delete your own account.');
  if (employee.role !== ROLES.USER) throw httpError(409, 'Only regular User accounts can be deleted.');

  const updated = await User.findOneAndUpdate(
    { _id: id, role: ROLES.USER, deletedAt: { $exists: false } },
    {
      $set: { status: ACCOUNT_STATUSES.INACTIVE, deletedAt: new Date() },
      $inc: { tokenVersion: 1 }
    },
    { new: true }
  );
  if (!updated) throw httpError(404, 'Employee not found.');
  return toSafeUser(updated);
}
