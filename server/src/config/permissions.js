// Permission catalogue: "<module>.<action>". Owners get "*".
export const MODULES = {
  students: ['view', 'create', 'edit', 'delete', 'promote', 'export'],
  families: ['view', 'create', 'edit', 'delete', 'discount'],
  classes: ['view', 'create', 'edit', 'delete'],
  sessions: ['view', 'create', 'edit'],
  admissions: ['view', 'edit', 'convert'],
  fees: ['view', 'generate', 'collect', 'edit', 'discount', 'void', 'structure'],
  funds: ['view', 'create', 'edit'],
  attendance: ['view', 'mark', 'edit'],
  staffAttendance: ['view', 'mark'],
  exams: ['view', 'create', 'edit', 'marks', 'publish'],
  diary: ['view', 'create', 'delete'],
  staff: ['view', 'create', 'edit', 'delete'],
  payroll: ['view', 'generate', 'pay', 'loans'],
  accounts: ['view', 'journal', 'chart'],
  expenses: ['view', 'create', 'edit', 'delete'],
  announcements: ['view', 'create', 'send'],
  helpdesk: ['view', 'reply', 'assign'],
  tasks: ['view', 'create', 'edit'],
  reports: ['view', 'export'],
  audit: ['view'],
  settings: ['view', 'edit', 'roles', 'users'],
  ai: ['owner', 'tools'],
  campuses: ['view', 'create', 'edit'],
};

export const ALL_PERMISSIONS = Object.entries(MODULES).flatMap(([m, acts]) => acts.map((a) => `${m}.${a}`));

// Built-in role templates. Custom roles can be created from ALL_PERMISSIONS.
export const ROLE_TEMPLATES = {
  owner: ['*'],
  principal: ALL_PERMISSIONS.filter((p) => !p.startsWith('settings.roles') && !p.startsWith('ai.owner')),
  accountant: [
    'students.view', 'families.view', 'fees.view', 'fees.generate', 'fees.collect', 'funds.view',
    'payroll.view', 'payroll.generate', 'payroll.pay', 'payroll.loans', 'accounts.view', 'accounts.journal',
    'expenses.view', 'expenses.create', 'expenses.edit', 'reports.view', 'reports.export', 'classes.view',
  ],
  clerk: ['students.view', 'students.create', 'families.view', 'families.create', 'fees.view', 'fees.collect', 'classes.view', 'admissions.view'],
  teacher: ['students.view', 'classes.view', 'attendance.view', 'attendance.mark', 'exams.view', 'exams.marks', 'diary.view', 'diary.create', 'helpdesk.view', 'helpdesk.reply', 'tasks.view'],
  parent: [],
};

export const can = (user, perm) => {
  if (!user) return false;
  const perms = user.permissions || [];
  return perms.includes('*') || perms.includes(perm);
};
