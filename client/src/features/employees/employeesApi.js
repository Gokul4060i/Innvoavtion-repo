import { api, qs } from '@/services/api';

export const employeesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getEmployees: build.query({ query: () => '/employees', providesTags: ['Employee', 'Task'] }),
    getEmployee: build.query({ query: ({ id }) => `/employees/${id}`, providesTags: ['Employee'] }),
    saveEmployee: build.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/employees/${id}` : '/employees', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Employee', 'Role', 'Audit'],
    }),
    disableEmployee: build.mutation({ query: ({ id }) => ({ url: `/employees/${id}`, method: 'DELETE' }), invalidatesTags: ['Employee', 'Task', 'Role', 'Audit'] }),
    resendInvite: build.mutation({ query: ({ id }) => ({ url: `/employees/${id}/resend-invite`, method: 'POST' }), invalidatesTags: ['Audit'] }),

    getRoles: build.query({ query: () => '/roles', providesTags: ['Role', 'Employee'] }),
    getPermissionCatalogue: build.query({ query: () => '/roles/permissions' }),
    saveRole: build.mutation({ query: ({ id, ...body }) => ({ url: id ? `/roles/${id}` : '/roles', method: id ? 'PUT' : 'POST', body }), invalidatesTags: ['Role', 'Audit'] }),
    deleteRole: build.mutation({ query: ({ id }) => ({ url: `/roles/${id}`, method: 'DELETE' }), invalidatesTags: ['Role', 'Audit'] }),

    getAuditLog: build.query({ query: (params = {}) => `/audit-log${qs(params)}`, providesTags: ['Audit'] }),
  }),
});

export const {
  useGetEmployeesQuery,
  useGetEmployeeQuery,
  useSaveEmployeeMutation,
  useDisableEmployeeMutation,
  useResendInviteMutation,
  useGetRolesQuery,
  useGetPermissionCatalogueQuery,
  useSaveRoleMutation,
  useDeleteRoleMutation,
  useGetAuditLogQuery,
} = employeesApi;
