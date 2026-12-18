import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type { NewTask, TaskChange, TasksRepository } from './tasks-repository';

function useTasksRepository(): TasksRepository {
  const { tasks } = useRepositories();
  if (!tasks) throw new Error('Repositories.tasks is not provided');
  return tasks;
}

export const taskKeys = { list: (tripId: string) => ['tasks', tripId] as const };

export function useTasks(tripId: string) {
  const tasks = useTasksRepository();
  return useQuery({
    queryKey: taskKeys.list(tripId),
    queryFn: () => tasks.list(tripId),
    enabled: Boolean(tripId),
  });
}

export function useTaskWrites(tripId: string) {
  const tasks = useTasksRepository();
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: taskKeys.list(tripId) });
  return {
    create: useMutation({ mutationFn: (input: NewTask) => tasks.create(tripId, input), onSettled }),
    update: useMutation({
      mutationFn: ({ id, change }: { id: string; change: TaskChange }) =>
        tasks.update(tripId, id, change),
      onSettled,
    }),
    remove: useMutation({ mutationFn: (id: string) => tasks.remove(tripId, id), onSettled }),
  };
}
