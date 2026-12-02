/** Cart, wishlist and session hooks: server-side for signed-in customers, on-device for guests. */
import { useDispatch, useSelector } from 'react-redux';
import { quoteBody, lineCount, errorMessage } from '@brightnest/shared';
import { api } from './api';
import { guestActions } from './guest';

export function useSession() {
  const s = useSelector((st) => st.session);
  return { ...s, isSignedIn: Boolean(s.token && s.user), isReady: s.status === 'ready' };
}

export function useCart({ shippingMethod, paymentMethod } = {}) {
  const dispatch = useDispatch();
  const { isSignedIn } = useSession();
  const guest = useSelector((s) => s.guest);

  const server = api.useGetCartQuery({ shippingMethod, paymentMethod }, { skip: !isSignedIn });
  const body = quoteBody(guest.items, { couponCode: guest.couponCode, shippingMethod, paymentMethod });
  const quote = api.useQuoteCartQuery(body, { skip: isSignedIn || guest.items.length === 0 });

  const [addServer] = api.useAddCartItemMutation();
  const [setServer] = api.useSetCartItemMutation();
  const [removeServer] = api.useRemoveCartItemMutation();
  const [clearServer] = api.useClearCartMutation();
  const [applyServer, applyState] = api.useApplyCouponMutation();
  const [removeCouponServer] = api.useRemoveCouponMutation();
  const [validate, validateState] = api.endpoints.quoteCart.useLazyQuery();

  const data = isSignedIn ? server.data : guest.items.length ? quote.data : null;
  const items = data?.items ?? (isSignedIn ? [] : guest.items);

  return {
    items,
    count: lineCount(items),
    quote: data,
    couponCode: isSignedIn ? data?.couponCode : guest.couponCode,
    isLoading: isSignedIn ? server.isLoading : quote.isLoading,
    isFetching: isSignedIn ? server.isFetching : quote.isFetching,
    error: isSignedIn ? server.error : quote.error,
    refetch: isSignedIn ? server.refetch : quote.refetch,
    applyingCoupon: applyState.isLoading || validateState.isFetching,
    async add(line) {
      if (isSignedIn) await addServer({ productId: line.productId, variantId: line.variantId, quantity: line.quantity || 1 }).unwrap();
      else dispatch(guestActions.addItem(line));
    },
    setQuantity: (variantId, quantity) => (isSignedIn ? setServer({ variantId, quantity }).unwrap() : dispatch(guestActions.setQuantity({ variantId, quantity }))),
    remove: (variantId) => (isSignedIn ? removeServer({ variantId }).unwrap() : dispatch(guestActions.removeItem(variantId))),
    clear: () => (isSignedIn ? clearServer().unwrap() : dispatch(guestActions.clearCart())),
    /** Resolves to null on success or an error message. */
    async applyCoupon(code) {
      try {
        if (isSignedIn) await applyServer(code).unwrap();
        else {
          const r = await validate({ ...body, couponCode: code }).unwrap();
          if (r.couponError) return r.couponError;
          dispatch(guestActions.setCoupon(r.couponCode));
        }
        return null;
      } catch (e) {
        return errorMessage(e);
      }
    },
    removeCoupon: () => (isSignedIn ? removeCouponServer().unwrap() : dispatch(guestActions.setCoupon(null))),
  };
}

export function useWishlist() {
  const dispatch = useDispatch();
  const { isSignedIn } = useSession();
  const localIds = useSelector((s) => s.guest.wishlist);
  const server = api.useGetWishlistQuery(undefined, { skip: !isSignedIn });
  const [add] = api.useAddWishlistMutation();
  const [remove] = api.useRemoveWishlistMutation();
  const ids = isSignedIn ? server.data?.ids || [] : localIds;
  return {
    ids,
    products: isSignedIn ? server.data?.products : null,
    isLoading: isSignedIn && server.isLoading,
    has: (id) => ids.includes(id),
    toggle: (id) => (!isSignedIn ? dispatch(guestActions.toggleWishlist(id)) : ids.includes(id) ? remove(id) : add(id)),
  };
}
