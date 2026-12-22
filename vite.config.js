import { defineConfig, loadEnv } from 'vite'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// Build only: Vite's dev server needs an inline script and a websocket this policy would block.
// The only address the app may contact is the coach's own Supabase project (when one is configured), so injected
// code cannot send athlete data anywhere else.
// style-src-attr allows style attributes only (the Review stage's layout uses them); style sheets stay restricted,
// and a style attribute cannot fetch anything because img-src and connect-src block outside addresses.
// The body tracker runs in a worker script of its own, which this page policy doesn't cover: it fetches its model
// (from Google, or the app's own models/ folder) and runs WebAssembly there, and nothing else can reach that worker.
const csp = (supabase) => ({
  name: 'racm-csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: `default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src blob:; manifest-src 'self'; worker-src 'self'; connect-src ${supabase ? `${supabase} ${supabase.replace(/^http/, 'ws')}` : "'none'"}; base-uri 'none'; form-action 'none'`,
    },
    injectTo: 'head-prepend',
  }],
})

// The screens load separately (see Root.jsx), so the page names them for the offline helper to save: without this, a
// screen not opened yet would be missing with no signal. Browsers ignore rel="offline"; public/sw.js reads the href.
const offlineFiles = () => ({
  name: 'racm-offline-files',
  apply: 'build',
  transformIndexHtml: (html, { bundle }) => {
    const found = new Set();
    const add = (name) => {
      if (!bundle[name] || bundle[name].isEntry || found.has(name)) return;
      found.add(name);
      bundle[name].imports.forEach(add);
    };
    // shortcut: a new lazy() screen must be added to this list or it is missing offline until opened once.
    for (const c of Object.values(bundle)) if (/\/(App|ArcherApp|chartDraw)\.jsx$/.test(c.facadeModuleId || '')) add(c.fileName);
    return [...found].map((f) => ({ tag: 'link', attrs: { rel: 'offline', href: `./${f}` }, injectTo: 'head' }));
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const supabase = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL;
  return {
    define: { __APP_VERSION__: JSON.stringify((process.env.GITHUB_SHA || 'local').slice(0, 7)) },
    base: './', // relative paths: the same build works at a site root, in a sub-folder and from a file
    build: { cssCodeSplit: false }, // one stylesheet: screens that load later cannot change the order of its rules
    worker: { format: 'es' }, // the body tracker's worker loads its engines on demand
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    plugins: [react(), tailwindcss(), offlineFiles(), csp(supabase && new URL(supabase).origin)],
  };
})
