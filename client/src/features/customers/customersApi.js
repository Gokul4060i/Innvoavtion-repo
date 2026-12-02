import { accountEndpoints } from '@brightnest/shared';
import { api, qs } from '@/services/api';

export const customersApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...accountEndpoints(build),

    /* -------- admin -------- */
    getCustomers: build.query({ query: (params = {}) => `/users/customers${qs(params)}`, providesTags: ['Customer'] }),
    getCustomer: build.query({ query: ({ id }) => `/users/customers/${id}`, providesTags: (r, e, { id }) => [{ type: 'Customer', id }, 'Order'] }),
    setCustomerStatus: build.mutation({ query: ({ id, status }) => ({ url: `/users/customers/${id}/status`, method: 'PATCH', body: { status } }), invalidatesTags: ['Customer', 'Audit'] }),

    /* -------- support -------- */
    getTickets: build.query({ query: (params = {}) => `/support/tickets${qs(params)}`, providesTags: ['Ticket'] }),
    replyTicket: build.mutation({ query: ({ id, text, status }) => ({ url: `/support/tickets/${id}/reply`, method: 'POST', body: { text, status } }), invalidatesTags: ['Ticket', 'Activity'] }),
    assignTicket: build.mutation({ query: ({ id }) => ({ url: `/support/tickets/${id}/assign`, method: 'POST' }), invalidatesTags: ['Ticket', 'Activity'] }),

  }),
});

export const {
  useGetProfileQuery,
  useGetAccountSummaryQuery,
  useUpdateProfileMutation,
  useGetAddressesQuery,
  useSaveAddressMutation,
  useDeleteAddressMutation,
  useSubmitContactMutation,
  useGetCustomersQuery,
  useGetCustomerQuery,
  useSetCustomerStatusMutation,
  useGetTicketsQuery,
  useReplyTicketMutation,
  useAssignTicketMutation,
  useGetNotificationsQuery,
  useMarkNotificationsReadMutation,
} = customersApi;
