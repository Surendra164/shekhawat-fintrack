import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useEmployees } from '../hooks/useEmployees.js';
import {
  createEmployee,
  deleteEmployee,
  updateEmployee,
  updateEmployeeStatus
} from '../services/employeeService.js';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../components/ui/Table.jsx';
import { Input, Select } from '../components/ui/Input.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { RoleBadge } from '../components/ui/RoleBadge.jsx';

const PAGE_SIZE = 10;
const emptyForm = {
  fullName: '', email: '', password: '', employeeId: '', department: '',
  designation: '', phoneNumber: '', role: 'USER'
};

function validateForm(form, mode) {
  const errors = {};
  const fullName = form.fullName.trim();
  const email = form.email.trim();
  if (fullName.length < 2 || fullName.length > 120) errors.fullName = 'Name must be 2 to 120 characters.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid company email address.';
  if (!form.department.trim() || form.department.trim().length > 100) errors.department = 'Department is required and must be at most 100 characters.';
  if (!form.designation.trim() || form.designation.trim().length > 100) errors.designation = 'Designation is required and must be at most 100 characters.';
  if (form.employeeId.trim().length > 50) errors.employeeId = 'Employee ID must be at most 50 characters.';
  if (form.phoneNumber.trim().length > 30) errors.phoneNumber = 'Phone number must be at most 30 characters.';
  if (mode === 'create') {
    const passwordBytes = new TextEncoder().encode(form.password).length;
    if (form.password.length < 12) errors.password = 'Password must contain at least 12 characters.';
    else if (passwordBytes > 72) errors.password = 'Password must be at most 72 UTF-8 bytes.';
    if (!['USER', 'MANAGER'].includes(form.role)) errors.role = 'Choose an employee or manager role.';
  }
  return errors;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date);
}

function getErrorMessage(error) {
  return error?.apiError?.message || error?.message || 'The request could not be completed. Please try again.';
}

function getFieldErrors(error) {
  return error?.apiError?.fieldErrors || {};
}

function EmployeeForm({ mode, employee, onCancel, onSubmit, isSaving, errorMessage, serverFieldErrors }) {
  const [form, setForm] = useState(() => mode === 'edit' ? {
    fullName: employee.fullName || '',
    department: employee.department || '',
    designation: employee.designation || '',
    phoneNumber: employee.phoneNumber || ''
  } : { ...emptyForm });
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? validateForm(form, mode) : {};
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    const nextErrors = validateForm(form, mode);
    if (Object.keys(nextErrors).length) return;
    const payload = mode === 'create'
      ? {
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password,
          ...(form.employeeId.trim() ? { employeeId: form.employeeId.trim() } : {}),
          department: form.department.trim(),
          designation: form.designation.trim(),
          ...(form.phoneNumber.trim() ? { phoneNumber: form.phoneNumber.trim() } : {}),
          role: form.role
        }
      : {
          fullName: form.fullName.trim(),
          department: form.department.trim(),
          designation: form.designation.trim(),
          phoneNumber: form.phoneNumber.trim() || null
        };
    onSubmit(payload);
  };

  return <form onSubmit={submit} noValidate className="space-y-4">
    {errorMessage && <Alert tone="danger" title="Could not save employee">{errorMessage}</Alert>}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Input label="Full name" name="fullName" value={form.fullName} onChange={update('fullName')} maxLength={120} required error={errors.fullName || serverFieldErrors.fullName} autoComplete="name" />
      {mode === 'create'
        ? <Input label="Company email" name="email" type="email" value={form.email} onChange={update('email')} maxLength={254} required error={errors.email || serverFieldErrors.email} autoComplete="email" />
        : <Input label="Company email" name="email" type="email" value={employee.email || ''} disabled hint="Email changes are not supported." />}
      {mode === 'create' && <Input label="Temporary password" name="password" type="password" value={form.password} onChange={update('password')} required error={errors.password || serverFieldErrors.password} hint="At least 12 characters. It will not be shown again." autoComplete="new-password" />}
      {mode === 'create' && <Select label="Role" name="role" value={form.role} onChange={update('role')} error={errors.role || serverFieldErrors.role} options={[{ value: 'USER', label: 'Employee' }, { value: 'MANAGER', label: 'Manager' }]} />}
      {mode === 'create' && <Input label="Employee ID" name="employeeId" value={form.employeeId} onChange={update('employeeId')} maxLength={50} error={errors.employeeId || serverFieldErrors.employeeId} hint="Optional. Must be unique if provided." />}
      <Input label="Department" name="department" value={form.department} onChange={update('department')} maxLength={100} required error={errors.department || serverFieldErrors.department} />
      <Input label="Designation" name="designation" value={form.designation} onChange={update('designation')} maxLength={100} required error={errors.designation || serverFieldErrors.designation} />
      <Input label="Phone number" name="phoneNumber" type="tel" value={form.phoneNumber} onChange={update('phoneNumber')} maxLength={30} error={errors.phoneNumber || serverFieldErrors.phoneNumber} />
    </div>
    <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
      <Button variant="secondary" onClick={onCancel} disabled={isSaving}>Cancel</Button>
      <Button type="submit" disabled={isSaving} aria-busy={isSaving}>
        {isSaving && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />}
        {isSaving ? 'Saving…' : mode === 'create' ? 'Create employee' : 'Save changes'}
      </Button>
    </div>
  </form>;
}

export function AdminEmployeesPage() {
  const { currentUser } = useAuth();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [actionKey, setActionKey] = useState('');
  const [formError, setFormError] = useState('');
  const [formFieldErrors, setFormFieldErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const params = useMemo(() => ({
    page,
    limit: PAGE_SIZE,
    ...(search ? { search } : {}),
    ...(role ? { role } : {})
  }), [page, search, role]);
  const employeesResource = useEmployees(params);
  const employees = employeesResource.data?.employees || [];
  const pagination = employeesResource.data?.pagination;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const closeModal = () => {
    if (actionKey === 'form') return;
    setModalMode(null);
    setSelectedEmployee(null);
    setFormError('');
    setFormFieldErrors({});
  };

  const openCreate = () => {
    setSelectedEmployee(null);
    setFormError('');
    setFormFieldErrors({});
    setModalMode('create');
  };

  const openEdit = (employee) => {
    setSelectedEmployee(employee);
    setFormError('');
    setFormFieldErrors({});
    setModalMode('edit');
  };

  const submitForm = async (payload) => {
    setActionKey('form');
    setFormError('');
    setFormFieldErrors({});
    try {
      if (modalMode === 'create') {
        await createEmployee(payload);
        setNotice({ tone: 'success', message: 'Employee account created.' });
        setPage(1);
        setSearchInput('');
        setSearch('');
      } else {
        await updateEmployee(selectedEmployee.id, payload);
        setNotice({ tone: 'success', message: 'Employee profile updated.' });
      }
      setModalMode(null);
      setSelectedEmployee(null);
      employeesResource.refetch();
    } catch (error) {
      setFormError(getErrorMessage(error));
      setFormFieldErrors(getFieldErrors(error));
    } finally {
      setActionKey('');
    }
  };

  const runConfirmedAction = async () => {
    if (!confirmation) return;
    const { employee, type } = confirmation;
    const key = `${type}:${employee.id}`;
    setActionKey(key);
    try {
      if (type === 'status') {
        const nextStatus = employee.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        await updateEmployeeStatus(employee.id, nextStatus);
        setNotice({ tone: 'success', message: `${employee.fullName} is now ${nextStatus.toLowerCase()}.` });
      } else {
        await deleteEmployee(employee.id);
        setNotice({ tone: 'success', message: `${employee.fullName} was deactivated and retained for historical records.` });
      }
      setConfirmation(null);
      employeesResource.refetch();
    } catch (error) {
      setNotice({ tone: 'danger', message: getErrorMessage(error) });
    } finally {
      setActionKey('');
    }
  };

  const columns = [
    { key: 'fullName', header: 'Employee', render: (_value, employee) => <div className="min-w-40"><p className="font-semibold text-ink">{employee.fullName}</p><p className="mt-1 break-all text-[11px] text-muted">{employee.email}</p></div> },
    { key: 'employeeId', header: 'Employee ID', render: (value) => value || '—' },
    { key: 'department', header: 'Department', render: (value) => value || '—' },
    { key: 'role', header: 'Role', render: (value) => <RoleBadge role={value} /> },
    { key: 'status', header: 'Status', render: (value) => <Badge tone={value === 'ACTIVE' ? 'success' : 'neutral'} dot>{value === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge> },
    { key: 'createdAt', header: 'Created', render: (value) => formatDate(value) }
  ];

  const rowActions = (employee) => {
    const isSelf = employee.id === currentUser?.id;
    const isBusy = actionKey.endsWith(`:${employee.id}`);
    return <div className="flex min-w-44 flex-wrap justify-end gap-2">
      <Button size="sm" variant="secondary" onClick={() => openEdit(employee)} disabled={Boolean(actionKey)}>Edit</Button>
      <Button size="sm" variant={employee.status === 'ACTIVE' ? 'secondary' : 'primary'} onClick={() => setConfirmation({ type: 'status', employee })} disabled={Boolean(actionKey) || (isSelf && employee.status === 'ACTIVE')} title={isSelf && employee.status === 'ACTIVE' ? 'You cannot deactivate your own account.' : undefined}>
        {isBusy ? 'Please wait…' : employee.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
      </Button>
      {employee.role === 'USER' && <Button size="sm" variant="danger" onClick={() => setConfirmation({ type: 'delete', employee })} disabled={Boolean(actionKey)}>Delete</Button>}
    </div>;
  };

  const confirmationIsDelete = confirmation?.type === 'delete';
  const confirmationNextStatus = confirmation?.employee.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

  return <div className="space-y-7">
    <PageHeader
      eyebrow="Administration"
      title="Employee management"
      description="Create employee and manager accounts, update profiles, and manage account access."
      action={<Button onClick={openCreate}>Create employee</Button>}
    />

    {notice && <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>{notice.message}</Alert>}
    {employeesResource.error && <Alert tone="danger" title="Employee list could not be loaded">{employeesResource.error.message || 'Check your connection and try again.'}</Alert>}

    <Card className="p-4 sm:p-6">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div><h2 className="text-base font-bold text-ink">Company accounts</h2><p className="mt-1 text-xs text-muted">Search by name, email, or department. Results are paginated by the server.</p></div>
        <p className="text-xs text-muted" aria-live="polite">{pagination ? `${pagination.totalItems} accounts` : ''}</p>
      </div>
      <DataTable
        columns={columns}
        data={employees}
        getRowId={(employee) => employee.id}
        caption="Company employee accounts"
        searchable
        searchValue={searchInput}
        onSearchChange={(value) => setSearchInput(value.slice(0, 100))}
        searchLabel="Search employees"
        searchPlaceholder="Name, email, or department"
        filters={[{ key: 'role', label: 'Role', value: role, onChange: (value) => { setRole(value); setPage(1); }, options: [{ value: '', label: 'All roles' }, { value: 'ADMIN', label: 'Admin' }, { value: 'USER', label: 'Employee' }, { value: 'MANAGER', label: 'Manager' }] }]}
        loading={employeesResource.isLoading}
        emptyTitle={search || role ? 'No matching employees' : 'No employee accounts yet'}
        emptyDescription={search || role ? 'Try changing the search or role filter.' : 'Create an employee or manager account to get started.'}
        toolbar={<Button size="sm" variant="secondary" onClick={employeesResource.refetch} disabled={employeesResource.isLoading}>Refresh</Button>}
        rowActions={rowActions}
        paginate
        page={page}
        pageSize={pagination?.limit || PAGE_SIZE}
        totalItems={pagination?.totalItems || 0}
        onPageChange={setPage}
      />
      <p className="mt-4 text-[11px] leading-5 text-muted">Employee deletion is a soft delete: only regular employee accounts can be deactivated this way. Their account record remains for historical references.</p>
    </Card>

    <Modal
      open={Boolean(modalMode)}
      onClose={closeModal}
      title={modalMode === 'create' ? 'Create employee account' : 'Edit employee profile'}
      description={modalMode === 'create' ? 'Create a regular employee or Manager account. Admin accounts are not created here.' : 'Update the supported profile fields. Role, email, employee ID, and account status are protected.'}
      size="lg"
    >
      {modalMode && <EmployeeForm
        key={`${modalMode}:${selectedEmployee?.id || 'new'}`}
        mode={modalMode}
        employee={selectedEmployee || {}}
        onCancel={closeModal}
        onSubmit={submitForm}
        isSaving={actionKey === 'form'}
        errorMessage={formError}
        serverFieldErrors={formFieldErrors}
      />}
    </Modal>

    <ConfirmDialog
      open={Boolean(confirmation)}
      onCancel={() => { if (!actionKey) setConfirmation(null); }}
      onConfirm={runConfirmedAction}
      isLoading={Boolean(actionKey)}
      title={confirmationIsDelete ? 'Deactivate this employee account?' : `${confirmationNextStatus === 'ACTIVE' ? 'Activate' : 'Deactivate'} this account?`}
      description={confirmationIsDelete
        ? `${confirmation?.employee.fullName}'s regular employee account will be marked inactive and retained for historical records. This cannot be undone from this screen.`
        : confirmation?.type === 'status'
          ? `${confirmation?.employee.fullName}'s status will change to ${confirmationNextStatus}. Changing status invalidates existing login sessions. The only active Admin or Manager cannot be deactivated.`
          : undefined}
      confirmLabel={confirmationIsDelete ? 'Deactivate and retain' : confirmationNextStatus === 'ACTIVE' ? 'Activate account' : 'Deactivate account'}
      danger={confirmationNextStatus === 'INACTIVE'}
    />
  </div>;
}
