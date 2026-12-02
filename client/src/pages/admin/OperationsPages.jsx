import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Pencil, UserX, ClipboardList, Lock, Download, Info, Send } from 'lucide-react';
import {
  PageHeader, Tabs, DataTable, Button, IconButton, StatusBadge, Modal, ConfirmDialog, Field, Input, Select, Textarea, Avatar, Card, CardHeader,
  Checkbox, Badge, SkeletonRows, ErrorState,
} from '@/components/ui';
import { InventoryTable, MovementsTable } from '@/features/inventory/InventoryViews';
import {
  useGetEmployeesQuery, useSaveEmployeeMutation, useDisableEmployeeMutation, useResendInviteMutation, useGetRolesQuery, useGetPermissionCatalogueQuery,
  useSaveRoleMutation, useDeleteRoleMutation, useGetAuditLogQuery,
} from '@/features/employees/employeesApi';
import { useCreateTaskMutation, TASK_TYPES } from '@/features/tasks/tasksApi';
import { useAuth } from '@/features/auth/permissions';
import { useToast } from '@/hooks/useToast';
import { useDisclosure } from '@/hooks/useDisclosure';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { employeeSchema, roleSchema, taskSchema } from '@/validations';
import { errorMessage, fieldErrors } from '@/services/api';
import { downloadCsv } from '@/utils/csv';
import { formatDateTime, timeAgo, titleCase, cn } from '@/utils/format';

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */
export function InventoryPage() {
  useDocumentTitle('Inventory');
  const [tab, setTab] = useState('stock');
  return (
    <>
      <PageHeader title="Inventory" description="Stock on hand per SKU and every movement in and out." />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'Stock levels' }, { value: 'movements', label: 'Stock movements' }]} />
      {tab === 'stock' ? <InventoryTable /> : <MovementsTable />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Employees                                                           */
/* ------------------------------------------------------------------ */
function EmployeeForm({ open, onClose, employee, roles }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveEmployeeMutation();
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm({ resolver: zodResolver(employeeSchema) });
  useEffect(() => {
    if (open) reset(employee ? { id: employee.id, name: employee.name, email: employee.email, phone: employee.phone, title: employee.title, roleId: employee.roleId, status: employee.status === 'inactive' ? 'inactive' : 'active' } : { name: '', email: '', phone: '', title: '', roleId: '', status: 'active' });
  }, [open, employee, reset]);
  const submit = handleSubmit(async (v) => {
    try {
      await save(v).unwrap();
      toast.success(employee ? 'Employee updated' : 'Invitation sent', employee ? undefined : `${v.email} will receive a link to set their password.`);
      onClose();
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => setError(k, { message: m }));
      toast.error('Could not save', errorMessage(e));
    }
  });
  return (
    <Modal open={open} onClose={onClose} title={employee ? 'Edit employee' : 'Invite employee'} description={employee ? undefined : "They'll get an email with a link to set their own password."} size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>{employee ? 'Save' : 'Send invitation'}</Button></>}>
      <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" error={errors.name?.message} required><Input {...register('name')} /></Field>
        <Field label="Job title" error={errors.title?.message} required><Input {...register('title')} /></Field>
        <Field label="Work email" error={errors.email?.message} required><Input type="email" {...register('email')} /></Field>
        <Field label="Phone" error={errors.phone?.message}><Input type="tel" {...register('phone')} /></Field>
        <Field label="Role" error={errors.roleId?.message} hint="Controls which modules they can open." required>
          <Select placeholder="Choose a role" {...register('roleId')} options={roles.filter((r) => !r.system).map((r) => ({ value: r.id, label: `${r.name} (${r.area === 'admin' ? 'admin dashboard' : 'employee workspace'})` }))} />
        </Field>
        {employee && employee.status !== 'invited' && <Field label="Status"><Select {...register('status')} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive — signed out, cannot sign in' }]} /></Field>}
      </form>
    </Modal>
  );
}

function AssignTaskForm({ open, onClose, employee, employees }) {
  const toast = useToast();
  const [create, { isLoading }] = useCreateTaskMutation();
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(taskSchema) });
  useEffect(() => {
    if (open) reset({ title: '', description: '', type: 'other', assigneeId: employee?.id || '', priority: 'normal', dueAt: new Date(Date.now() + 86400000).toISOString().slice(0, 10) });
  }, [open, employee, reset]);
  const submit = handleSubmit(async (v) => {
    if (await toast.run(create({ ...v, dueAt: new Date(`${v.dueAt}T18:00:00`).toISOString() }), 'Task assigned', 'They will see it in their workspace.')) onClose();
  });
  const assignable = employees.filter((e) => e.status === 'active' && !e.isAdmin);
  return (
    <Modal open={open} onClose={onClose} title="Assign a task" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={isLoading}>Assign</Button></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Title" error={errors.title?.message} required><Input {...register('title')} /></Field>
        <Field label="Details" error={errors.description?.message}><Textarea rows={3} {...register('description')} /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Assign to" error={errors.assigneeId?.message} required>
            <Select placeholder="Choose…" {...register('assigneeId')} options={assignable.map((e) => ({ value: e.id, label: e.name }))} />
          </Field>
          <Field label="Type"><Select {...register('type')} options={Object.entries(TASK_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
          <Field label="Priority"><Select {...register('priority')} options={['low', 'normal', 'high'].map((p) => ({ value: p, label: titleCase(p) }))} /></Field>
          <Field label="Due" error={errors.dueAt?.message} required><Input type="date" {...register('dueAt')} /></Field>
        </div>
      </form>
    </Modal>
  );
}

export function EmployeesPage() {
  useDocumentTitle('Employees');
  const toast = useToast();
  const { user } = useAuth();
  const { data = [], isLoading, isError, error, refetch } = useGetEmployeesQuery();
  const { data: roles = [] } = useGetRolesQuery();
  const [disable, { isLoading: disabling }] = useDisableEmployeeMutation();
  const [resend] = useResendInviteMutation();
  const form = useDisclosure();
  const task = useDisclosure();
  const confirm = useDisclosure();
  return (
    <>
      <PageHeader
        title="Employees"
        description="People who can sign in to the admin dashboard or the employee workspace."
        actions={<><Button variant="outline" icon={ClipboardList} onClick={() => task.open(null)}>Assign task</Button><Button icon={Plus} onClick={() => form.open(null)}>Invite employee</Button></>}
      />
      <DataTable
        data={data}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        searchKeys={['name', 'email', 'title']}
        filters={[
          { key: 'roleId', label: 'All roles', options: roles.filter((r) => !r.system).map((r) => ({ value: r.id, label: r.name })) },
          { key: 'status', label: 'All statuses', options: [{ value: 'active', label: 'Active' }, { value: 'invited', label: 'Invited' }, { value: 'inactive', label: 'Inactive' }] },
        ]}
        columns={[
          { key: 'name', header: 'Employee', sortable: true, cell: (e) => <div className="flex items-center gap-3"><Avatar name={e.name} size="sm" /><div><p className="font-medium">{e.name}{e.id === user?.id && <span className="ml-1.5 text-xs text-ink-muted">(you)</span>}</p><p className="text-xs text-ink-muted">{e.email}</p></div></div> },
          { key: 'role', header: 'Role', cell: (e) => <><p>{e.role?.name}</p><p className="text-xs text-ink-muted">{e.title}</p></>, sortValue: (e) => e.role?.name },
          { key: 'openTasks', header: 'Open tasks', align: 'right', hideBelow: 'md', sortable: true },
          { key: 'lastActiveAt', header: 'Last sign-in', hideBelow: 'lg', cell: (e) => (e.lastActiveAt ? timeAgo(e.lastActiveAt) : 'Never') },
          { key: 'status', header: 'Status', cell: (e) => (e.status === 'invited' ? <Badge tone="info" dot>Invited</Badge> : <StatusBadge status={e.status} />) },
          {
            key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
            cell: (e) =>
              !e.isAdmin && (
                <div className="flex justify-end gap-0.5">
                  {e.status === 'invited' && <IconButton label={`Resend invitation to ${e.name}`} icon={Send} size="icon-sm" onClick={() => toast.run(resend({ id: e.id }), 'Invitation re-sent')} />}
                  {e.status === 'active' && e.role?.area === 'staff' && <IconButton label={`Assign task to ${e.name}`} icon={ClipboardList} size="icon-sm" onClick={() => task.open(e)} />}
                  <IconButton label="Edit" icon={Pencil} size="icon-sm" onClick={() => form.open(e)} />
                  {e.status !== 'inactive' && <IconButton label="Remove access" icon={UserX} size="icon-sm" variant="danger-ghost" onClick={() => confirm.open(e)} />}
                </div>
              ),
          },
        ]}
      />
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted"><Info className="h-3.5 w-3.5" /> Administrator accounts are created with the server seed script and can't be edited here.</p>
      <EmployeeForm open={form.isOpen} onClose={form.close} employee={form.data} roles={roles} />
      <AssignTaskForm open={task.isOpen} onClose={task.close} employee={task.data} employees={data} />
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={disabling}
        title={`Remove ${confirm.data?.name}'s access?`}
        description="They're signed out immediately and can't sign in again. Their open orders, returns and tasks go back to unassigned. Their history stays in the audit log."
        confirmLabel="Remove access"
        onConfirm={async () => { if (await toast.run(disable({ id: confirm.data.id }), 'Access removed')) confirm.close(); }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Roles & permissions                                                 */
/* ------------------------------------------------------------------ */
function RoleEditor({ role, catalogue, onSaved, onDelete }) {
  const toast = useToast();
  const [save, { isLoading }] = useSaveRoleMutation();
  const isNew = !role.id;
  const locked = role.system;
  const delegable = new Set(catalogue.delegable);
  const [perms, setPerms] = useState(role.permissions || []);
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm({ resolver: zodResolver(roleSchema) });
  useEffect(() => {
    reset({ id: role.id, name: role.name, description: role.description, area: role.area });
    setPerms(role.permissions || []);
  }, [role, reset]);
  const changed = isDirty || [...perms].sort().join() !== [...(role.permissions || [])].sort().join();
  const toggle = (key) => setPerms((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  const toggleGroup = (keys, on) => setPerms((p) => (on ? [...new Set([...p, ...keys])] : p.filter((k) => !keys.includes(k))));
  const submit = handleSubmit(async (v) => {
    try {
      const res = await save({ ...v, permissions: perms }).unwrap();
      toast.success(isNew ? 'Role created' : 'Role saved', 'Changes apply to signed-in staff on their next action.');
      onSaved(res);
    } catch (e) {
      toast.error('Could not save role', errorMessage(e));
    }
  });

  return (
    <Card>
      <CardHeader
        title={isNew ? 'New role' : role.name}
        description={locked ? 'Administrators always hold every permission.' : `${perms.length} permissions · ${role.memberCount ?? 0} members`}
        action={!isNew && !locked && <Button size="sm" variant="danger-ghost" onClick={onDelete}>Delete role</Button>}
      />
      <form onSubmit={submit} noValidate>
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <Field label="Role name" error={errors.name?.message} required><Input {...register('name')} disabled={locked} /></Field>
          <Field label="Signs in to"><Select {...register('area')} disabled={locked} options={[{ value: 'staff', label: 'Employee workspace' }, { value: 'admin', label: 'Admin dashboard' }]} /></Field>
          <Field label="Description" className="sm:col-span-2"><Input {...register('description')} disabled={locked} /></Field>
        </div>
        <div className="divide-y divide-line border-t border-line">
          {catalogue.groups.map((g) => {
            const keys = g.items.map((i) => i.key).filter((k) => delegable.has(k));
            const all = keys.length > 0 && keys.every((k) => perms.includes(k));
            return (
              <fieldset key={g.group} className="px-5 py-4" disabled={locked}>
                <div className="mb-3 flex items-center justify-between">
                  <legend className="text-sm font-semibold">{g.group}</legend>
                  {!locked && keys.length > 0 && <button type="button" onClick={() => toggleGroup(keys, !all)} className="text-xs text-gold-600 hover:underline">{all ? 'Clear all' : 'Select all'}</button>}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {g.items.map((i) => {
                    const adminOnly = !delegable.has(i.key);
                    return (
                      <Checkbox key={i.key} label={<>{i.label}{adminOnly && <Lock className="ml-1 inline h-3 w-3 text-ink-muted" aria-label="Administrators only" />}</>} description={adminOnly ? 'Administrators only' : i.key} checked={locked || perms.includes(i.key)} disabled={locked || adminOnly} onChange={() => toggle(i.key)} />
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
        {!locked && (
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <Button type="submit" loading={isLoading} disabled={!changed}>{isNew ? 'Create role' : 'Save permissions'}</Button>
          </div>
        )}
      </form>
    </Card>
  );
}

export function RolesPage() {
  useDocumentTitle('Roles & permissions');
  const toast = useToast();
  const { data: roles = [], isLoading, isError, error, refetch } = useGetRolesQuery();
  const { data: catalogue } = useGetPermissionCatalogueQuery();
  const [remove, { isLoading: removing }] = useDeleteRoleMutation();
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const confirm = useDisclosure();
  const selected = draft || roles.find((r) => r.id === selectedId) || roles[0];

  return (
    <>
      <PageHeader title="Roles & permissions" description="Decide what each kind of employee can see and do. The API enforces these on every request." actions={<Button icon={Plus} onClick={() => setDraft({ name: '', description: '', area: 'staff', permissions: ['tasks.view'] })}>New role</Button>} />
      {isLoading || !catalogue ? <SkeletonRows rows={6} /> : isError ? <ErrorState error={error} onRetry={refetch} /> : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
          <ul className="space-y-1.5" aria-label="Roles">
            {roles.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => { setDraft(null); setSelectedId(r.id); }}
                  aria-current={!draft && selected?.id === r.id}
                  className={cn('w-full rounded-xl border px-4 py-3 text-left transition', !draft && selected?.id === r.id ? 'border-gold-400 bg-gold-50' : 'border-line bg-surface hover:border-line-strong')}
                >
                  <span className="flex items-center gap-2 text-sm font-medium">{r.name}{r.system && <Lock className="h-3.5 w-3.5 text-ink-muted" aria-label="System role" />}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{r.area === 'admin' ? 'Admin' : 'Workspace'} · {r.permissions.length} perms · {r.memberCount} members</span>
                </button>
              </li>
            ))}
            {draft && <li className="rounded-xl border border-gold-400 bg-gold-50 px-4 py-3 text-sm font-medium">New role (unsaved)</li>}
          </ul>
          {selected && <RoleEditor role={selected} catalogue={catalogue} onSaved={(r) => { setDraft(null); setSelectedId(r.id); }} onDelete={() => confirm.open(selected)} />}
        </div>
      )}
      <ConfirmDialog
        open={confirm.isOpen}
        onClose={confirm.close}
        loading={removing}
        title={`Delete the ${confirm.data?.name} role?`}
        description="Roles that still have members can't be deleted. Reassign those employees first."
        onConfirm={async () => {
          if (await toast.run(remove({ id: confirm.data.id }), 'Role deleted')) {
            confirm.close();
            setSelectedId(null);
          }
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */
export function AuditLogPage() {
  useDocumentTitle('Audit log');
  const [params, setParams] = useState({ page: 1 });
  const { data, isLoading, isError, error, refetch } = useGetAuditLogQuery({ ...params, limit: 20 });
  const rows = data?.items || [];
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every sensitive change made by staff, newest first. Entries can't be edited or deleted."
        actions={<Button variant="outline" icon={Download} disabled={!rows.length} onClick={() => downloadCsv('audit-log-page.csv', rows, [
          { label: 'When', value: (a) => a.at }, { label: 'Who', value: (a) => a.actor }, { label: 'Role', value: (a) => a.actorRole }, { label: 'Action', value: (a) => a.action },
          { label: 'Entity', value: (a) => a.entity }, { label: 'Record', value: (a) => a.entityLabel }, { label: 'Detail', value: (a) => a.detail }, { label: 'IP', value: (a) => a.ip },
        ])}>Export this page</Button>}
      />
      <DataTable
        remote
        total={data?.total || 0}
        onQueryChange={setParams}
        data={rows}
        loading={isLoading}
        error={isError && error}
        onRetry={refetch}
        pageSize={20}
        searchKeys={['actor']}
        searchPlaceholder="Search person, record or detail"
        filters={[{ key: 'entity', label: 'All records', options: (data?.entities || []).map((e) => ({ value: e, label: titleCase(e) })) }]}
        columns={[
          { key: 'at', header: 'When', cell: (a) => <span className="whitespace-nowrap" title={formatDateTime(a.at)}>{timeAgo(a.at)}</span> },
          { key: 'actor', header: 'Who', cell: (a) => <div className="flex items-center gap-2"><Avatar name={a.actor} size="sm" /><div><p>{a.actor}</p>{a.actorRole && <p className="text-xs text-ink-muted">{a.actorRole}</p>}</div></div> },
          { key: 'action', header: 'Action', cell: (a) => <><Badge tone={['deleted', 'cancelled', 'blocked', 'disabled', 'deactivated', 'rejected'].includes(a.action) ? 'danger' : a.action === 'created' ? 'success' : 'neutral'}>{titleCase(a.action)}</Badge> <span className="ml-1 text-ink-soft">{a.entity}</span></> },
          { key: 'entityLabel', header: 'Record', cell: (a) => <span className="font-medium">{a.entityLabel}</span> },
          { key: 'detail', header: 'Detail', hideBelow: 'md', cell: (a) => <span className="text-ink-soft">{a.detail}</span> },
          { key: 'ip', header: 'IP', hideBelow: 'lg', cell: (a) => <span className="font-mono text-xs text-ink-muted">{a.ip}</span> },
        ]}
      />
    </>
  );
}
