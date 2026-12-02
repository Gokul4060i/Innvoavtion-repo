import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';

let a;
beforeAll(async () => {
  const { boot, resetDb, seedWorld, agents } = await import('./helpers.js');
  const ctx = await boot();
  await resetDb();
  await seedWorld(ctx);
  a = await agents(ctx.app);
});
afterAll(() => mongoose.disconnect());

const hero = (extra) => ({ eyebrow: '', title: 'Clean home', subtitle: '', ctaLabel: 'Shop', ctaHref: '/shop', secondaryLabel: '', secondaryHref: '', ...extra });
const FILE = `/uploads/${'a'.repeat(32)}-lg.webp`;
const room = (extra) => ({ title: 'Kitchen', description: 'Grease and crumbs', imageUrl: FILE, imageAlt: 'A kitchen', href: '/shop?category=kitchen-care', active: true, ...extra });
const putRooms = (rooms, agent = a.admin) => agent.put('/api/v1/content/home').send({ rooms });
const getRooms = async () => (await a.anon.get('/api/v1/content/home')).body.data.rooms;

describe('Homepage rooms', () => {
  it('starts empty, so the storefront can fall back to categories', async () => {
    expect(await getRooms()).toEqual([]);
  });

  it('adds rooms in order and keeps ids stable through edits and reordering', async () => {
    expect((await putRooms([room({ id: 'rm-123' }), room({ id: 'rm-456', title: 'Bathroom', imageUrl: '', imageAlt: '' })])).status).toBe(200);
    const [kitchen, bathroom] = await getRooms();
    expect(kitchen).toMatchObject({ title: 'Kitchen', description: 'Grease and crumbs', imageUrl: FILE, imageAlt: 'A kitchen', active: true });
    expect(bathroom).toMatchObject({ title: 'Bathroom', imageUrl: '' });
    expect(kitchen.id).toMatch(/^[a-f\d]{24}$/);

    await putRooms([{ ...bathroom, active: false }, { ...kitchen, title: 'Kitchen & pantry' }]);
    const after = await getRooms();
    expect(after.map((r) => r.id)).toEqual([bathroom.id, kitchen.id]);
    expect(after.map((r) => r.title)).toEqual(['Bathroom', 'Kitchen & pantry']);
    expect(after[0].active).toBe(false);

    await putRooms([]);
    expect(await getRooms()).toEqual([]);
  });

  it.each([
    ['a blank title', { title: '   ' }],
    ['a long title', { title: 'x'.repeat(41) }],
    ['a long description', { description: 'x'.repeat(121) }],
    ['an outside image', { imageUrl: 'https://evil.example/x.png' }],
    ['a crafted image path', { imageUrl: '/uploads/../../etc/passwd' }],
    ['an outside link', { href: 'https://evil.example' }],
    ['a protocol-relative link', { href: '//evil.example' }],
  ])('refuses %s', async (_name, extra) => {
    expect((await putRooms([room(extra)])).status).toBe(400);
  });

  it('allows at most 8 rooms', async () => {
    expect((await putRooms(Array.from({ length: 8 }, () => room()))).status).toBe(200);
    expect((await putRooms(Array.from({ length: 9 }, () => room()))).status).toBe(400);
    await putRooms([]);
  });

  it('requires the content permission', async () => {
    expect((await putRooms([room()], a.alice)).status).toBe(403);
    expect((await putRooms([room()], a.anon)).status).toBe(401);
  });
});

describe('Homepage hero image', () => {
  it('has no image until one is published', async () => {
    const res = await a.anon.get('/api/v1/content/home');
    expect(res.status).toBe(200);
    expect(res.body.data.hero).toMatchObject({ imageUrl: '', imageAlt: '' });
  });

  it('publishes an uploaded image, then removes it', async () => {
    const sharp = (await import('sharp')).default;
    const img = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#9fbaa8' } }).png().toBuffer();
    const up = await a.admin.post('/api/v1/uploads/images').attach('file', img, { filename: 'hero.png', contentType: 'image/png' });
    expect(up.status).toBe(201);

    const saved = await a.admin.put('/api/v1/content/home').send({ hero: hero({ imageUrl: up.body.data.url, imageAlt: 'Folded cloths' }) });
    expect(saved.status).toBe(200);
    const pub = await a.anon.get('/api/v1/content/home');
    expect(pub.body.data.hero).toMatchObject({ imageUrl: up.body.data.url, imageAlt: 'Folded cloths' });

    await a.admin.put('/api/v1/content/home').send({ hero: hero({ imageUrl: '', imageAlt: '' }) });
    expect((await a.anon.get('/api/v1/content/home')).body.data.hero.imageUrl).toBe('');
  });

  it('keeps the image when other homepage sections are saved', async () => {
    await a.admin.put('/api/v1/content/home').send({ hero: hero({ imageUrl: FILE }) });
    await a.admin.put('/api/v1/content/home').send({ announcement: { enabled: true, text: 'Hello' } });
    expect((await a.anon.get('/api/v1/content/home')).body.data.hero.imageUrl).toBe(FILE);
  });

  it('stores all three images independently', async () => {
    const [main, left, right] = ['a', 'b', 'c'].map((c) => `/uploads/${c.repeat(32)}-lg.webp`);
    const all = { imageUrl: main, imageAlt: 'Main', imageLeftUrl: left, imageLeftAlt: 'Left', imageRightUrl: right, imageRightAlt: 'Right' };
    expect((await a.admin.put('/api/v1/content/home').send({ hero: hero(all) })).status).toBe(200);
    expect((await a.anon.get('/api/v1/content/home')).body.data.hero).toMatchObject(all);

    const leftGone = { ...all, imageLeftUrl: '', imageLeftAlt: '' };
    await a.admin.put('/api/v1/content/home').send({ hero: hero(leftGone) });
    expect((await a.anon.get('/api/v1/content/home')).body.data.hero).toMatchObject(leftGone);
  });

  describe.each(['imageUrl', 'imageLeftUrl', 'imageRightUrl'])('%s', (field) => {
    it.each([
      ['https://evil.example/x.png'],
      ['//evil.example/x.png'],
      ['javascript:alert(1)'],
      ['/uploads/../../etc/passwd'],
      ['/uploads/not-a-real-name.webp'],
    ])('refuses %s', async (url) => {
      expect((await a.admin.put('/api/v1/content/home').send({ hero: hero({ [field]: url }) })).status).toBe(400);
    });
  });

  it('keeps hero images when rooms are saved, and rooms when the hero is saved', async () => {
    await a.admin.put('/api/v1/content/home').send({ hero: hero({ imageUrl: FILE }) });
    await a.admin.put('/api/v1/content/home').send({ rooms: [room({ title: 'Kept' })] });
    await a.admin.put('/api/v1/content/home').send({ hero: hero({ imageUrl: FILE, title: 'New headline' }) });
    const home = (await a.anon.get('/api/v1/content/home')).body.data;
    expect(home.hero).toMatchObject({ imageUrl: FILE, title: 'New headline' });
    expect(home.rooms.map((r) => r.title)).toEqual(['Kept']);
    await a.admin.put('/api/v1/content/home').send({ rooms: [] });
  });

  it('requires the content permission', async () => {
    expect((await a.alice.put('/api/v1/content/home').send({ hero: hero({ imageUrl: FILE }) })).status).toBe(403);
    expect((await a.anon.put('/api/v1/content/home').send({ hero: hero({ imageUrl: FILE }) })).status).toBe(401);
  });
});
