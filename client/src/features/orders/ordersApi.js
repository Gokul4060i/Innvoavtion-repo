import { customerOrderEndpoints } from '@brightnest/shared';
import { api, qs } from '@/services/api';

export { ORDER_STATUSES, PAYMENT_STATUSES, paymentMethodLabel } from '@brightnest/shared';

const orderTags = ['Order', 'Product', 'Inventory', 'Movement', 'Coupon', 'Cart', 'Report', 'Notification'];

export const ordersApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...customerOrderEndpoints(build),

    /* -------- staff -------- */
    getOrders: build.query({ query: (params = {}) => `/orders${qs(params)}`, providesTags: ['Order'] }),
    getOrderQueue: build.query({ query: (params = {}) => `/orders/queue${qs(params)}`, providesTags: ['Order'] }),
    getOrder: build.query({ query: ({ id }) => `/orders/${id}`, providesTags: (r, e, { id }) => [{ type: 'Order', id }, 'Order'] }),
    updateOrderStatus: build.mutation({
      query: ({ id, ...body }) => ({ url: `/orders/${id}/status`, method: 'POST', body }),
      invalidatesTags: [...orderTags, 'Task', 'Activity', 'Audit'],
    }),
    cancelOrder: build.mutation({ query: ({ id, reason }) => ({ url: `/orders/${id}/cancel`, method: 'POST', body: { reason } }), invalidatesTags: [...orderTags, 'Task', 'Audit'] }),
    assignOrder: build.mutation({ query: ({ id, userId }) => ({ url: `/orders/${id}/assign`, method: 'POST', body: { userId } }), invalidatesTags: ['Order', 'Activity', 'Audit'] }),
    addOrderNote: build.mutation({ query: ({ id, text }) => ({ url: `/orders/${id}/notes`, method: 'POST', body: { text } }), invalidatesTags: ['Order', 'Activity'] }),
    retryRefund: build.mutation({ query: ({ paymentId }) => ({ url: `/payments/${paymentId}/retry-refund`, method: 'POST' }), invalidatesTags: ['Order', 'Audit'] }),
  }),
});

export const {
  usePlaceOrderMutation,
  useGetMyOrdersQuery,
  useGetMyOrderQuery,
  useCancelMyOrderMutation,
  useVerifyPaymentMutation,
  useGetPaymentIntentMutation,
  useGetOrdersQuery,
  useGetOrderQueueQuery,
  useGetOrderQuery,
  useUpdateOrderStatusMutation,
  useCancelOrderMutation,
  useAssignOrderMutation,
  useAddOrderNoteMutation,
  useRetryRefundMutation,
} = ordersApi;
