import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {basename,extname,resolve} from 'node:path';

// Only application-owned, public resources belong here. Tenant uploads and
// authenticated responses keep their existing URLs and cache policies.
export const publicClientAssets=[
 '/assets/bootstrap.js',
 '/assets/atenva-mark-green.png',
 '/assets/atenva-mark-green-192.webp',
 '/assets/fonts/bricolage-grotesque.woff2'
];

export async function versionPublicClientAssets(publicDir,output){
 const files={},replacements=[];
 for(const source of publicClientAssets){
  const content=await readFile(resolve(publicDir,source.slice(1))),extension=extname(source);
  const hash=createHash('sha256').update(content).digest('hex').slice(0,12);
  const name=`asset-${basename(source,extension)}-${hash}${extension}`;
  await writeFile(resolve(output,name),content);
  files[name]={source,bytes:content.length};
  const escaped=source.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  replacements.push([new RegExp(escaped+'(?:\\?[^\\s\"\'<>)]*)?(?=[\\s\"\'<>)]|$)','g'),'/build/'+name]);
 }
 return {files,rewrite:text=>replacements.reduce((value,[pattern,url])=>value.replace(pattern,url),text)};
}
