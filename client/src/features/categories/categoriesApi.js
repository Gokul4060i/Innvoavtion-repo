import { categoryEndpoints } from '@brightnest/shared';
import { api } from '@/services/api';

export const categoriesApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...categoryEndpoints(build),
    saveCategory: build.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/categories/${id}` : '/categories', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Category', 'Audit'],
    }),
    deleteCategory: build.mutation({
      query: ({ id }) => ({ url: `/categories/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Category', 'Audit'],
    }),
  }),
});

export const { useGetCategoriesQuery, useSaveCategoryMutation, useDeleteCategoryMutation } = categoriesApi;
