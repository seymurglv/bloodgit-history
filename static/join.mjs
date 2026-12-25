// Joins the modules of the interface into one file, so that a visitor asks for a dozen files and not for forty. It knows
// only the way they are written here: `import { a, b } from './name.js';` on one line, and `export` before what is given out.
import { readFile } from 'node:fs/promises';
import { join as path } from 'node:path';

const IMPORT = /^import \{([^}]*)\} from '\.\/([\w-]+)\.js';$/gm;
const LATER = /^await import\('\.\/([\w-]+)\.js'\);$/m; // a module that must not run before what stands above
const GIVEN = /^export (?:async )?(?:const|function|class) (\w+)/gm;

/** One text with `entry` and everything it needs, each module in a scope of its own. `folders` are where modules are found. */
export async function join(entry, folders) {
  const done = new Set();
  const open = [];
  const read = async (name) => {
    for (const folder of folders) try { return await readFile(path(folder, `${name}.js`), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    throw new Error(`no module ${name}`);
  };
  const add = async (name, last) => {
    if (done.has(name)) return '';
    if (open.includes(name)) throw new Error(`modules in a circle: ${[...open, name].join(', ')}`);
    open.push(name);
    let text = await read(name);
    let before = '';
    for (const [, , other] of text.matchAll(IMPORT)) before += await add(other);
    const given = [...text.matchAll(GIVEN)].map(([, one]) => one);
    text = text.replace(IMPORT, (_, names, other) => `const {${names.replaceAll(' as ', ': ')}} = of_${other.replaceAll('-', '_')};`).replace(/^export /gm, '');
    const later = text.match(LATER);
    if (later) { const more = await add(later[1], true); text = text.replace(LATER, () => more); }
    if (/^\s*(import|export)\b(?!\.)/m.test(text)) throw new Error(`${name}.js has an import or export that can't be joined`);
    open.pop();
    done.add(name);
    return `${before}/* ${name}.js */\n${last ? `{\n${text}}\n` : `const of_${name.replaceAll('-', '_')} = (() => {\n${text}return { ${given.join(', ')} };\n})();\n`}`;
  };
  return add(entry, true);
}
