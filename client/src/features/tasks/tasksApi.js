import { api, qs } from '@/services/api';

export const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done'];
export const TASK_TYPES = { pack_order: 'Pack order', restock: 'Restock', stock_count: 'Stock count', return_inspection: 'Return inspection', support_ticket: 'Support ticket', other: 'Other' };

export const tasksApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMyTasks: build.query({ query: () => '/tasks', transformResponse: (r) => r.items, providesTags: ['Task'] }),
    getTask: build.query({ query: ({ id }) => `/tasks/${id}`, providesTags: (r, e, { id }) => [{ type: 'Task', id }, 'Task'] }),
    createTask: build.mutation({ query: (body) => ({ url: '/tasks', method: 'POST', body }), invalidatesTags: ['Task', 'Employee', 'Audit'] }),
    updateTask: build.mutation({ query: ({ id, ...body }) => ({ url: `/tasks/${id}`, method: 'PATCH', body }), invalidatesTags: ['Task', 'Activity', 'Employee'] }),
    getActivity: build.query({ query: (params = {}) => `/activity${qs({ limit: 100, ...params })}`, transformResponse: (r) => r.items, providesTags: ['Activity', 'Audit'] }),
  }),
});

export const { useGetMyTasksQuery, useGetTaskQuery, useCreateTaskMutation, useUpdateTaskMutation, useGetActivityQuery } = tasksApi;
