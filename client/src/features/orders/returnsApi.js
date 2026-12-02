import { customerReturnEndpoints } from '@brightnest/shared';
import { api, qs } from '@/services/api';

export { RETURN_NEXT } from '@brightnest/shared';

export const returnsApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...customerReturnEndpoints(build),
    getReturns: build.query({ query: (params = {}) => `/returns${qs({ limit: 100, ...params })}`, providesTags: ['Return'] }),
    assignReturn: build.mutation({ query: ({ id, userId }) => ({ url: `/returns/${id}/assign`, method: 'POST', body: { userId } }), invalidatesTags: ['Return', 'Activity', 'Audit'] }),
    updateReturn: build.mutation({
      query: ({ id, ...body }) => ({ url: `/returns/${id}/status`, method: 'POST', body }),
      invalidatesTags: ['Return', 'Order', 'Inventory', 'Product', 'Movement', 'Audit', 'Activity'],
    }),
  }),
});

export const { useGetMyReturnsQuery, useRequestReturnMutation, useGetReturnsQuery, useAssignReturnMutation, useUpdateReturnMutation } = returnsApi;
