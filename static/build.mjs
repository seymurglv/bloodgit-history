// Builds the site that needs no server: node static/build.mjs OUT [--records FILE] [--origin URL]
// OUT/site is what visitors get; vercel.json says how Vercel serves it. The repositories come from data/, or from a
// JSON list, which may be compressed with gzip. The origin is the address the site will have, for link previews.
// The pages and pictures are drawn here once by the same program that runs in the browser, `engine.wasm`.
import { copyFile, cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { startEngine } from './engine.js';
import { join as joined } from './join.mjs';

const here = import.meta.dirname;
const web = join(here, '..', 'web');
const FONTS = ['title', 'text', 'bold'].map((name) => `fonts/poster-${name}.ttf`);

/** Replaces the one place where `from` stands, and stops the build when it isn't there: then the interface has changed. */
function change(page, from, to) {
  if (page.split(from).length !== 2) throw new Error(`expected once: ${from}`);
  return page.replace(from, () => to);
}

/* Several threads draw, each with the program and all repositories. */
if (!isMainThread) {
  const { inputs, out, repos, others } = workerData;
  // Nothing can be asked of GitHub here.
  const ask = await startEngine(inputs.wasm, inputs, { send: () => false, find: () => undefined, missing: () => false, hasToken: () => false });
  const draw = (path) => {
    const { status, body } = ask(path);
    if (status !== 200) throw new Error(`${path}: ${status}`);
    return body;
  };
  const write = async (name, content) => {
    await mkdir(dirname(join(out, name)), { recursive: true });
    await writeFile(join(out, name), content);
  };
  for (const [path, name] of others) await write(name, draw(path));
  for (const repo of repos) {
    await write(`${repo}.html`, draw(`/${repo}`));
    await write(`${repo}.png`, draw(`/${repo}.png`));
  }
  parentPort.close();
} else {
  const { positionals: [target], values } = parseArgs({ allowPositionals: true, options: { records: { type: 'string' }, origin: { type: 'string', default: '' } } });
  if (!target) throw new Error('usage: node static/build.mjs OUT [--records FILE] [--origin URL]');
  const out = join(target, 'site');
  const files = join(out, '-', 'web');

  /* The files of the interface, and what the program needs in the browser. */
  await cp(web, files, { recursive: true, filter: (name) => !name.endsWith('index.html') && (!name.endsWith('.js') || name.endsWith('theme.js')) });
  await copyFile(join(here, 'engine.wasm'), join(files, 'engine.wasm'));
  for (const name of ['page', 'worker']) await writeFile(join(files, `${name}.js`), await joined(name, [here, web]));
  await writeFile(join(files, 'app.css'), `${await readFile(join(web, 'app.css'), 'utf8')}\n${await readFile(join(here, 'static.css'), 'utf8')}`);

  let records;
  if (values.records) {
    records = await readFile(values.records);
    if (values.records.endsWith('.gz')) records = gunzipSync(records);
  } else {
    const folder = join(here, '..', 'data');
    const names = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort();
    records = Buffer.from(`[\n${(await Promise.all(names.map(async (name) => (await readFile(join(folder, name), 'utf8')).trim()))).join(',\n')}\n]\n`);
  }
  await writeFile(join(files, 'records.json'), records);

  await writeFile(join(files, 'setup.json'), JSON.stringify({ size: records.length, fonts: FONTS }));

  /* The server's page, with `page.js` between the interface and the server that isn't there. */
  let template = await readFile(join(web, 'index.html'), 'utf8');
  template = change(template, '<script type="module" src="/-/web/app.js"></script>', '<script type="module" src="/-/web/page.js"></script>');
  template = change(template, 'The server and the ink are written in <a href="https://blood-lang.org/">Blood</a>.', 'All that is worked out and drawn here, and the ink, is written in <a href="https://blood-lang.org/">Blood</a> and runs in your browser.');

  const inputs = { wasm: await readFile(join(here, 'engine.wasm')), records, template, origin: values.origin, fonts: await Promise.all(FONTS.map((name) => readFile(join(web, name)))) };
  const repos = JSON.parse(records).map(({ repo }) => repo);
  const pages = [['/', 'index.html'], ...['top', 'map', 'random', 'compare', 'race'].map((name) => [`/${name}`, `${name}.html`])];
  const threads = Math.min(8, availableParallelism());
  await Promise.all(Array.from({ length: threads }, (_, i) => new Promise((done, stop) => {
    const worker = new Worker(import.meta.filename, { workerData: { inputs, out, repos: repos.filter((_, at) => at % threads === i), others: i ? [] : pages } });
    worker.on('error', stop).on('exit', done);
  })));

  /* Any other repository gets a page that finds out the rest by itself. */
  const any = (await readFile(join(out, 'compare.html'), 'utf8')).replaceAll('Compare · BloodGit History', 'BloodGit History').replace(/<meta property="og:url"[^>]*>\n/, '');
  await writeFile(join(out, 'any.html'), any);
  await writeFile(join(out, '404.html'), any);

  /* What search engines read first. */
  if (values.origin) {
    const listed = [...pages.map(([path]) => path), ...repos.map((repo) => `/${repo}`)].map((path) => `<url><loc>${values.origin}${path}</loc></url>`);
    await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.join('\n')}\n</urlset>\n`);
    await writeFile(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${values.origin}/sitemap.xml\n`);
  }
  console.log(`${repos.length} repositories in ${out}`);
}
