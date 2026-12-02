jest.mock('expo-secure-store', () => {
  const mem = new Map();
  return {
    getItemAsync: jest.fn(async (k) => mem.get(k) ?? null),
    setItemAsync: jest.fn(async (k, v) => void mem.set(k, v)),
    deleteItemAsync: jest.fn(async (k) => void mem.delete(k)),
  };
});
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-razorpay', () => ({ open: jest.fn() }));
// Icon fonts are native assets; in unit tests an icon renders nothing.
jest.mock('@expo/vector-icons/Ionicons', () => {
  const Icon = () => null;
  return { __esModule: true, default: Icon };
});
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(), signOut: jest.fn(async () => null) },
  GoogleSigninButton: Object.assign(() => null, { Size: { Wide: 1 }, Color: { Light: 1 } }),
  isSuccessResponse: (r) => r?.type === 'success',
  isErrorWithCode: (e) => Boolean(e && e.code !== undefined),
  statusCodes: { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' },
}));
