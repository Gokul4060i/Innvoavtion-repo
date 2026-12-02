import { contentEndpoints, taxInfo } from '@brightnest/shared';
import { api } from '@/services/api';

export const settingsApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...contentEndpoints(build),
    saveHomeContent: build.mutation({ query: (body) => ({ url: '/content/home', method: 'PUT', body }), invalidatesTags: ['Content', 'Audit'] }),
    getSettings: build.query({ query: () => '/settings', providesTags: ['Settings'] }),
    saveSettings: build.mutation({ query: ({ section, values }) => ({ url: `/settings/${section}`, method: 'PUT', body: values }), invalidatesTags: ['Settings', 'Audit'] }),
  }),
});

/** Courier names configured in Settings → Shipping (offered at dispatch). */
export function useCouriers() {
  const { data } = settingsApi.useGetPublicSettingsQuery();
  const list = data?.shipping?.couriers;
  return list?.length ? list : ['Delhivery', 'Blue Dart', 'DTDC', 'India Post', 'Ekart', 'Shiprocket'];
}

/** How prices relate to tax, from Settings → Tax: { inclusive, label, enabled, note }. */
export function useTaxInfo() {
  const { data } = settingsApi.useGetPublicSettingsQuery();
  return taxInfo(data);
}

export const { useGetHomeContentQuery, useSaveHomeContentMutation, useGetPublicSettingsQuery, useGetSettingsQuery, useSaveSettingsMutation } = settingsApi;
