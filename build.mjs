import { build } from 'esbuild'; import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2022', legalComments: 'inline' });
fs.writeFileSync('index.html', fs.readFileSync('src/template.html', 'utf8').replace('/*APP*/', () => r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')));
console.log(fs.statSync('index.html').size);
