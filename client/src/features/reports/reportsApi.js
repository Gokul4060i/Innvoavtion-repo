import { api, qs } from '@/services/api';
import { config } from '@/utils/config';

export const reportsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getDashboardStats: build.query({ query: ({ days = 30 } = {}) => `/reports/dashboard?days=${days}`, providesTags: ['Order', 'Product', 'Inventory', 'Customer', 'Review', 'Return', 'Report'] }),
    getReport: build.query({ query: ({ from, to }) => `/reports/sales${qs({ from, to })}`, providesTags: ['Order', 'Report'] }),
    getProductReport: build.query({ query: ({ from, to }) => `/reports/products${qs({ from, to })}`, providesTags: ['Order', 'Product', 'Inventory', 'Report'] }),
    getCouponReport: build.query({ query: ({ from, to }) => `/reports/coupons${qs({ from, to })}`, providesTags: ['Order', 'Coupon', 'Report'] }),
  }),
});

/** Server-generated CSV (streams every order in range, however many). */
export const ordersCsvUrl = ({ from, to }) => `${config.apiBaseUrl}/reports/orders.csv${qs({ from, to })}`;

/** Other server-generated CSV exports (opened as downloads; the session cookie authenticates them). */
export const reportCsvUrl = (name, { from, to } = {}) =>
  name === 'inventory' || name === 'customers' ? `${config.apiBaseUrl}/reports/${name}.csv` : `${config.apiBaseUrl}/reports/${name}${qs({ from, to, format: 'csv' })}`;

export const { useGetDashboardStatsQuery, useGetReportQuery, useGetProductReportQuery, useGetCouponReportQuery } = reportsApi;
