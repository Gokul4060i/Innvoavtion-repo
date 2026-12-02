import { productEndpoints } from '@brightnest/shared';
import { api, qs } from '@/services/api';

export const SORTS = {
  featured: { label: 'Featured' },
  newest: { label: 'Newest' },
  'price-asc': { label: 'Price: low to high' },
  'price-desc': { label: 'Price: high to low' },
  rating: { label: 'Top rated' },
};

export const productsApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...productEndpoints(build),

    /* -------- admin -------- */
    getAdminProducts: build.query({
      query: (params = {}) => `/products/admin/list${qs(params)}`,
      providesTags: ['Product'],
    }),
    getAdminProduct: build.query({
      query: ({ id }) => `/products/admin/${id}`,
      providesTags: (r, e, { id }) => [{ type: 'Product', id }],
    }),
    saveProduct: build.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/products/${id}` : '/products', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Product', 'Inventory', 'Audit', 'Category'],
    }),
    deleteProduct: build.mutation({
      query: ({ id }) => ({ url: `/products/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Product', 'Inventory', 'Audit', 'Category'],
    }),
    setProductStatus: build.mutation({
      query: ({ id, status }) => ({ url: `/products/${id}/status`, method: 'PATCH', body: { status } }),
      invalidatesTags: ['Product', 'Audit', 'Category'],
    }),
    uploadImage: build.mutation({
      query: (file) => {
        const form = new FormData();
        form.append('file', file);
        return { url: '/uploads/images', method: 'POST', body: form };
      },
    }),
  }),
});

export const {
  useGetProductsQuery,
  useGetFeaturedProductsQuery,
  useGetProductQuery,
  useGetProductsByIdsQuery,
  useGetAdminProductsQuery,
  useGetAdminProductQuery,
  useSaveProductMutation,
  useDeleteProductMutation,
  useSetProductStatusMutation,
  useUploadImageMutation,
} = productsApi;
