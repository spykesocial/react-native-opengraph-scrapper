import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Cheerio 1.2.0's selector stack expects the domutils 3 adapter interface.
// domutils 4 moved these type guards to domhandler; restore the seven aliases
// without replacing any of the patched domutils 4 implementation. The node
// type strings are shared by the domhandler 5 and 6 trees Cheerio uses.
// This hook is idempotent and can be removed once Cheerio supports domutils 4.
const require = createRequire(import.meta.url);
const moduleEntry = require.resolve('domutils');
const packageDir = path.dirname(path.dirname(moduleEntry));
const pkg = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'));

if (!pkg.version.startsWith('4.')) {
  process.exit(0);
}

const guardNames = ['isTag', 'isCDATA', 'isText', 'isComment', 'isDocument', 'isDirective', 'hasChildren'];
const domUtils = await import(pathToFileURL(moduleEntry).href);
const missingRuntime = guardNames.filter((name) => typeof domUtils[name] !== 'function');

if (missingRuntime.length > 0) {
  fs.appendFileSync(moduleEntry, `\n// Cheerio adapter compatibility.\nexport { ${missingRuntime.join(', ')} } from 'domhandler';\n`);
}

const typesEntry = moduleEntry.replace(/\.js$/, '.d.ts');
const types = fs.readFileSync(typesEntry, 'utf8');
const missingTypes = guardNames.filter((name) => !new RegExp(`\\b${name}\\b`).test(types));

if (missingTypes.length > 0) {
  fs.appendFileSync(typesEntry, `\n// Cheerio adapter compatibility.\nexport { ${missingTypes.join(', ')} } from 'domhandler';\n`);
}

if (missingRuntime.length > 0 || missingTypes.length > 0) {
  console.log(`Restored Cheerio's DOM type guards in domutils@${pkg.version}`);
}
