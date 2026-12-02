import { api } from '@/services/api';

export const couponsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCoupons: build.query({ query: () => '/coupons', providesTags: ['Coupon'] }),
    saveCoupon: build.mutation({ query: ({ id, ...body }) => ({ url: id ? `/coupons/${id}` : '/coupons', method: id ? 'PUT' : 'POST', body }), invalidatesTags: ['Coupon', 'Audit'] }),
    deleteCoupon: build.mutation({ query: ({ id }) => ({ url: `/coupons/${id}`, method: 'DELETE' }), invalidatesTags: ['Coupon', 'Audit'] }),
  }),
});

export const { useGetCouponsQuery, useSaveCouponMutation, useDeleteCouponMutation } = couponsApi;
