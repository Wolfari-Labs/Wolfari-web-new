import type { tasksVi } from './tasks.vi';

/** Trip to-dos (mock-only until the backend has tasks), English. */
export const tasksEn: typeof tasksVi = {
  title: 'Tasks',
  progress: '{{done}}/{{total}} tasks done',
  localOnly:
    'This list is kept in your browser only and is not shared with the group, because the server does not support tasks yet.',
  add: 'Add task',
  fields: {
    title: 'Task',
    titlePlaceholder: 'For example: book the cable car',
    assignee: 'Who',
    due: 'Due',
  },
  nobody: 'Nobody yet',
  you: 'You',
  noDue: 'No due date',
  filters: { label: 'Filter tasks', open: 'To do', mine: 'Mine', done: 'Done' },
  empty: {
    open: 'Nothing left to do. Add a new task above.',
    mine: 'You have not taken any task.',
    done: 'Nothing is done yet.',
  },
  listLabel: 'Task list',
  complete: 'Mark done: {{title}}',
  reopen: 'Reopen: {{title}}',
  take: 'I’ll do it',
  remove: 'Delete task: {{title}}',
  due: 'Due {{date}}',
  late: 'Overdue {{date}}',
  removed: 'Deleted “{{title}}”',
  failed: 'Could not save the change. Please try again.',
};
