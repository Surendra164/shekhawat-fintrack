export function toSafeUser(user) {
  return {
    id: (user._id || user.id).toString(),
    fullName: user.fullName,
    email: user.email,
    employeeId: user.employeeId,
    department: user.department,
    designation: user.designation,
    phoneNumber: user.phoneNumber,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}
