import {build,transform} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..'),publicDir=resolve(root,'public'),output=resolve(publicDir,'build');
await mkdir(output,{recursive:true});
let html=await readFile(resolve(publicDir,'index.html'),'utf8');
const sheets=[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"?]+)(?:\?[^\"]*)?"\s*\/>/g)];
if(!sheets.length)throw Error('No application stylesheets found.');
if(!/<script type="module" src="\/app\.js[^"]*"><\/script>/.test(html))throw Error('Source client entry not found.');
const css=await Promise.all(sheets.map(match=>readFile(resolve(publicDir,match[1].replace(/^\//,'')),'utf8')));
const style=await transform(css.join('\n'),{loader:'css',minify:true,legalComments:'none',target:['chrome100','firefox100','safari16']});const cssName=`styles-${createHash('sha256').update(style.code).digest('hex').slice(0,12)}.css`;await writeFile(resolve(output,cssName),style.code);
const result=await build({entryPoints:[resolve(publicDir,'app.js')],outdir:output,bundle:true,format:'esm',splitting:true,minify:true,legalComments:'none',target:'es2022',entryNames:'app-[hash]',chunkNames:'chunk-[hash]',metafile:true,write:true,plugins:[{name:'canonical-local-modules',setup(b){b.onResolve({filter:/^\.\.?\/.*\.js\?/},args=>({path:resolve(args.resolveDir,args.path.split('?')[0])}));}}]});
const entry=Object.entries(result.metafile.outputs).find(([,info])=>info.entryPoint=== 'public/app.js'||info.entryPoint===resolve(publicDir,'app.js'));if(!entry)throw Error('Client entry not generated.');const scriptName=entry[0].split('/').at(-1);
for(const match of sheets)html=html.replace(match[0],'');html=html.replace(/\s*<link rel="modulepreload"[^>]+>/g,'').replace(/<script type="module" src="\/app\.js[^\"]*"><\/script>/,`<script type="module" src="/build/${scriptName}"></script>`).replace('</head>',`<link rel="stylesheet" href="/build/${cssName}" />\n</head>`);
// Keep the login/theme bootstrap small and parser-blocking before first paint.
await writeFile(resolve(output,'index.html'),html);
const outputs=Object.fromEntries(Object.entries(result.metafile.outputs).map(([file,info])=>[file.split('/').at(-1),{bytes:info.bytes,entryPoint:info.entryPoint||null,imports:info.imports.map(i=>i.path.split('/').at(-1))}]));
await writeFile(resolve(output,'manifest.json'),JSON.stringify({script:scriptName,style:cssName,outputs,sourceStyleBytes:Buffer.byteLength(css.join('\n')),styleBytes:Buffer.byteLength(style.code)},null,2));console.log(`Client: ${scriptName}; ${cssName}; ${Object.keys(outputs).length} JavaScript files (lazy sections included).`);
