/**
 * One cart API for the whole UI. Signed-in customers: persistent server cart.
 * Guests: local cart priced by the server (POST /cart/quote) — prices are never computed here.
 */
import { useDispatch, useSelector } from 'react-redux';
import { cartEndpoints, cartLine, quoteBody, lineCount } from '@brightnest/shared';
import { api, errorMessage } from '@/services/api';
import { useAuth } from '@/features/auth/permissions';
import { addGuestItem, setGuestQuantity, removeGuestItem, clearGuestCart, setGuestCoupon, setCartDrawer } from './cartSlice';
import { track } from '@/services/analytics';

export const cartApi = api.injectEndpoints({
  endpoints: (build) => ({
    ...cartEndpoints(build),
  }),
});

const { useGetCartQuery, useQuoteCartQuery } = cartApi;

/** Display snapshot for a cart line, taken from a product + variant the shopper is looking at. */
/** sessionStorage key for a coupon code that arrived via a campaign link. */
export const PENDING_COUPON_KEY = 'bn_pending_coupon';

export { cartLine };

export function useCart({ shippingMethod, paymentMethod } = {}) {
  const dispatch = useDispatch();
  const { isCustomer } = useAuth();
  const guest = useSelector((s) => s.cart);

  const server = useGetCartQuery({ shippingMethod, paymentMethod }, { skip: !isCustomer });
  const guestBody = quoteBody(guest.items, { couponCode: guest.couponCode, shippingMethod, paymentMethod });
  const quote = useQuoteCartQuery(guestBody, { skip: isCustomer || guest.items.length === 0 });

  const [addServer] = cartApi.useAddCartItemMutation();
  const [setServer] = cartApi.useSetCartItemMutation();
  const [removeServer] = cartApi.useRemoveCartItemMutation();
  const [clearServer] = cartApi.useClearCartMutation();
  const [applyServer, applyState] = cartApi.useApplyCouponMutation();
  const [removeCouponServer] = cartApi.useRemoveCouponMutation();
  const [validate, validateState] = cartApi.endpoints.quoteCart.useLazyQuery();

  const data = isCustomer ? server.data : guest.items.length ? quote.data : null;
  // Before the guest quote arrives, show the local snapshot so the drawer isn't empty.
  const items = data?.items ?? (isCustomer ? [] : guest.items);
  const count = lineCount(items);

  return {
    isServer: isCustomer,
    items,
    count,
    subtotal: data?.subtotal ?? items.reduce((s, i) => s + i.price * i.quantity, 0),
    quote: data,
    couponCode: isCustomer ? data?.couponCode : guest.couponCode,
    isLoading: isCustomer ? server.isLoading : quote.isLoading,
    isFetching: isCustomer ? server.isFetching : quote.isFetching,
    error: isCustomer ? server.error : quote.error,
    refetch: isCustomer ? server.refetch : quote.refetch,
    applyingCoupon: applyState.isLoading || validateState.isFetching,

    async add(line, { openDrawer = true } = {}) {
      if (isCustomer) await addServer({ productId: line.productId, variantId: line.variantId, quantity: line.quantity || 1 }).unwrap();
      else dispatch(addGuestItem(line));
      track('add_to_cart', { ...line, quantity: line.quantity || 1 });
      if (openDrawer) dispatch(setCartDrawer(true));
    },
    setQuantity(variantId, quantity) {
      return isCustomer ? setServer({ variantId, quantity }).unwrap() : dispatch(setGuestQuantity({ variantId, quantity }));
    },
    remove(variantId) {
      return isCustomer ? removeServer({ variantId }).unwrap() : dispatch(removeGuestItem(variantId));
    },
    clear() {
      return isCustomer ? clearServer().unwrap() : dispatch(clearGuestCart());
    },
    /** Returns null on success or an error message. */
    async applyCoupon(code) {
      try {
        if (isCustomer) await applyServer(code).unwrap();
        else {
          const r = await validate({ ...guestBody, couponCode: code }).unwrap();
          if (r.couponError) return r.couponError;
          dispatch(setGuestCoupon(r.couponCode));
        }
        return null;
      } catch (e) {
        return errorMessage(e);
      }
    },
    removeCoupon() {
      return isCustomer ? removeCouponServer().unwrap() : dispatch(setGuestCoupon(null));
    },
    openDrawer: () => dispatch(setCartDrawer(true)),
    closeDrawer: () => dispatch(setCartDrawer(false)),
  };
}
