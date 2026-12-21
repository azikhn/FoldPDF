import { mkdir, copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
await mkdir('dist/vendor', { recursive:true });
for (const item of await readdir('src')) await copyFile('src/'+item,'dist/'+item);
const assets = {
 'pdfium.js':'@embedpdf/pdfium/dist/index.browser.js',
 'pdfium.wasm':'@embedpdf/pdfium/dist/pdfium.wasm',
 'pdf-lib.js':'pdf-lib/dist/pdf-lib.esm.min.js',
 'fflate.js':'fflate/esm/browser.js',
 'dm.woff2':'@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2'
};
for (const [name, path] of Object.entries(assets)) await copyFile('node_modules/'+path,'dist/vendor/'+name);
const notices = ['@embedpdf/pdfium/LICENSE','@embedpdf/pdfium/LICENSE.pdfium','pdf-lib/LICENSE.md','fflate/LICENSE','@fontsource-variable/dm-sans/LICENSE','@pdf-lib/standard-fonts/LICENSE.md','@pdf-lib/upng/LICENSE','pako/LICENSE','tslib/LICENSE.txt'];
let combined = '';
for (const name of notices) combined += name+'\n\n'+await readFile('node_modules/'+name,'utf8')+'\n\n';
await writeFile('dist/third-party.txt',combined);
