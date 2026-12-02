import reducer, { guestActions as a } from '../src/lib/guest';

test('guest cart and wishlist rules', () => {
  let s = reducer(undefined, a.hydrated({}));
  const line = { productId: 'p', variantId: 'v', quantity: 1, price: 10 };
  s = reducer(s, a.addItem(line));
  s = reducer(s, a.addItem({ ...line, quantity: 50 }));
  expect(s.items[0].quantity).toBe(20);
  s = reducer(s, a.setQuantity({ variantId: 'v', quantity: -3 }));
  expect(s.items[0].quantity).toBe(1);
  s = reducer(s, a.toggleWishlist('p'));
  expect(s.wishlist).toEqual(['p']);
  s = reducer(s, a.clearAll());
  expect(s).toMatchObject({ items: [], wishlist: [], couponCode: null, hydrated: true });
});
