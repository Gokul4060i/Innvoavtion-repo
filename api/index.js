// Vercel Function: every /api/*, /uploads/*, /sitemap.xml and /robots.txt request (plus link-preview
// bots) is routed here by vercel.json and handled by the Express app in server/.
export { default } from '../server/src/vercel.js';
