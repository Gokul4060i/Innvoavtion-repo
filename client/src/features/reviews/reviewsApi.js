import { customerReviewEndpoints } from '@brightnest/shared';
import { api, qs } from '@/services/api';

export const reviewsApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...customerReviewEndpoints(build),
    getReviews: build.query({ query: (params = {}) => `/reviews${qs(params)}`, providesTags: ['Review'] }),
    moderateReview: build.mutation({ query: ({ id, status }) => ({ url: `/reviews/${id}`, method: 'PATCH', body: { status } }), invalidatesTags: ['Review', 'Product', 'Audit'] }),
    deleteReview: build.mutation({ query: ({ id }) => ({ url: `/reviews/${id}`, method: 'DELETE' }), invalidatesTags: ['Review', 'Product', 'Audit'] }),
  }),
});

export const { useGetProductReviewsQuery, useGetMyReviewsQuery, useCreateReviewMutation, useGetReviewsQuery, useModerateReviewMutation, useDeleteReviewMutation } = reviewsApi;
