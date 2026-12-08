/**
 * Trip to-dos ("book the hotel", "change money"). The backend has no tasks API yet, so this
 * module only ever runs on local data behind the `tasks` feature flag (see src/lib/config.ts):
 * in memory in the demo, kept in this browser when the flag is turned on against the real API.
 * Nothing here is shared with the rest of the group until a server exists.
 */
export interface TripTask {
  id: string;
  trip_id: string;
  title: string;
  /** The member (membership id) who took it on, or null when nobody has. */
  assignee_member_id: string | null;
  /** Calendar date (YYYY-MM-DD) in the trip's time zone. */
  due_date: string | null;
  done: boolean;
  created_at: string;
  updated_at: string;
}

export interface NewTask {
  title: string;
  assigneeMemberId: string | null;
  dueDate: string | null;
}

export type TaskChange = Partial<
  Pick<TripTask, 'title' | 'assignee_member_id' | 'due_date' | 'done'>
>;

export interface TasksRepository {
  list(tripId: string): Promise<TripTask[]>;
  create(tripId: string, input: NewTask): Promise<TripTask>;
  update(tripId: string, taskId: string, change: TaskChange): Promise<TripTask>;
  remove(tripId: string, taskId: string): Promise<void>;
}
