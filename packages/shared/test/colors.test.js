import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imagesForColor, imageForVariant, cartLine } from '../src/index.js';

const gold = { id: 'g', url: '/g.webp', color: 'Gold' };
const onyx = { id: 'o', url: '/o.webp', color: 'Onyx' };
const detail = { id: 'd', url: '/d.webp', color: '' };

test('a colour shows its own photos first, then the all-colour ones', () => {
  assert.deepEqual(imagesForColor([detail, gold, onyx], 'gold').map((i) => i.id), ['g', 'd']);
  assert.deepEqual(imagesForColor([detail, gold, onyx], 'Onyx').map((i) => i.id), ['o', 'd']);
});

test('a colour without photos falls back to all-colour photos, then to everything', () => {
  assert.deepEqual(imagesForColor([detail, gold], 'Ivory').map((i) => i.id), ['d']);
  assert.deepEqual(imagesForColor([gold, onyx], 'Ivory').map((i) => i.id), ['g', 'o']);
  assert.deepEqual(imagesForColor([gold, detail], '').map((i) => i.id), ['d']);
});

test('cart lines use the chosen colour photo as the thumbnail', () => {
  const product = { id: 'p', slug: 's', name: 'Shirt', tone: 'sand', images: [gold, onyx] };
  const variant = { id: 'v', options: { Colour: 'Onyx', Size: 'M' }, price: 999, stock: 3 };
  assert.equal(imageForVariant(product, variant), '/o.webp');
  assert.equal(cartLine(product, variant).image, '/o.webp');
  assert.equal(cartLine(product, { ...variant, options: { Size: 'M' } }).image, '/g.webp');
});
