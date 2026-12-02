import { api, qs } from '@/services/api';

export const inventoryApi = api.injectEndpoints({
  endpoints: (build) => ({
    getInventory: build.query({ query: (params = {}) => `/inventory${qs(params)}`, providesTags: ['Inventory', 'Product'] }),
    adjustStock: build.mutation({
      query: ({ variantId, ...body }) => ({ url: `/inventory/${variantId}/adjust`, method: 'POST', body }),
      invalidatesTags: ['Inventory', 'Product', 'Movement', 'Audit', 'Activity', 'Report'],
    }),
    setThreshold: build.mutation({ query: ({ variantId, lowStockThreshold }) => ({ url: `/inventory/${variantId}/threshold`, method: 'PATCH', body: { lowStockThreshold } }), invalidatesTags: ['Inventory', 'Audit'] }),
    getStockMovements: build.query({ query: (params = {}) => `/inventory/movements${qs(params)}`, providesTags: ['Movement'] }),
  }),
});

export const { useGetInventoryQuery, useAdjustStockMutation, useSetThresholdMutation, useGetStockMovementsQuery } = inventoryApi;
