import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

test('the optimized brand PNG keeps every original RGBA pixel and full resolution',()=>{
 const png=readFileSync(new URL('../public/assets/atenva-mark-green.png',import.meta.url));assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(png.length<350000);
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);assert.deepEqual([width,height,png[24],png[25]],[1024,1024,8,6]);
 const chunks=[],metadata={};for(let offset=8;offset<png.length;){const size=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8),data=png.subarray(offset+8,offset+8+size);if(type==='IDAT')chunks.push(data);if(['sRGB','gAMA','pHYs'].includes(type))metadata[type]=data.toString('hex');offset+=size+12;}
 assert.deepEqual(metadata,{sRGB:'00',gAMA:'0000b18f',pHYs:'00000ec300000ec301'});
 // Decode the shipped 8-bit RGBA image independently of its compression/filter choices.
 const raw=inflateSync(Buffer.concat(chunks)),stride=width*4,pixels=Buffer.alloc(stride*height);assert.equal(raw.length,(stride+1)*height);let input=0;
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){const filter=raw[input++];assert.ok(filter<=4);for(let x=0;x<stride;x++){const index=y*stride+x,left=x>=4?pixels[index-4]:0,up=y?pixels[index-stride]:0,corner=y&&x>=4?pixels[index-stride-4]:0;const prediction=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,corner);pixels[index]=(raw[input++]+prediction)&255;}}
 assert.equal(createHash('sha256').update(pixels).digest('hex'),'0514e9886ca405e7a6218bfc77ca27c616db8033e24b0cc73785c1ef923b3db0');
});

test('the browser tab and visible brand use the compact WebP, retaining the original PNG fallback and Apple icon',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),icons=[...html.matchAll(/<link rel="icon"[^>]*>/g)].map(match=>match[0]),preferred=icons.find(link=>link.includes('data-default-brand')),apple=html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/)[1];
 assert.match(preferred,/type="image\/webp"/);assert.match(preferred,/href="\/assets\/atenva-mark-green-192.webp"/);assert.match(preferred,/data-fallback-href="\/assets\/atenva-mark-green.png"/);assert.equal(apple,'/assets/atenva-mark-green.png');assert.equal(icons.length,1,'Concurrent favicon hrefs trigger an unnecessary PNG download');
 const images=[...html.matchAll(/class="brand-mark-image" src="([^"]+)"/g)];assert.equal(images.length,3);assert.ok(images.every(image=>image[1]==='/assets/atenva-mark-green-192.webp'));
});

test('the compact brand WebP fits the splash logo at 3x pixel density',()=>{
 const webp=readFileSync(new URL('../public/assets/atenva-mark-green-192.webp',import.meta.url));
 assert.ok(webp.length<20000);
 assert.equal(webp.toString('ascii',8,16),'WEBPVP8L');
 const bits=webp.readUInt32LE(21);
 assert.deepEqual([(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1,(bits>>>28)&1],[192,192,1]);
});

test('the preencoded WebP is lossless VP8L with the full original dimensions and alpha channel',()=>{
 const webp=readFileSync(new URL('../public/assets/atenva-mark-green.webp',import.meta.url));assert.ok(webp.length<230000);assert.equal(webp.toString('ascii',0,4),'RIFF');assert.equal(webp.readUInt32LE(4)+8,webp.length);assert.equal(webp.toString('ascii',8,16),'WEBPVP8L');assert.equal(webp[20],0x2f);
 const bits=webp.readUInt32LE(21);assert.deepEqual([(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1,(bits>>>28)&1,bits>>>29],[1024,1024,1,0]);
 // Pin the preencoded file whose independent RGBA decoding matches the PNG.
 // Browser compositing is checked separately for decoder alpha rounding.
 // Builds copy these bytes; they do not need an image codec.
 assert.equal(createHash('sha256').update(webp).digest('hex'),'82319b53846b1e8c69f09e1974ba1d381ea770a581309da620d611b2725433ba');
});

test('the real early bootstrap falls back after a WebP failure without touching custom logos or looping on PNG errors',()=>{
 const preferred='/build/brand-version.webp',fallback='/build/original-version.png',attributes={'data-default-brand':preferred,'data-fallback-href':fallback,href:preferred,type:'image/webp'},icon={getAttribute:key=>attributes[key],setAttribute:(key,value)=>{attributes[key]=value;}};
 const image=src=>({tagName:'IMG',classList:{contains:()=>true},value:src,getAttribute(){return this.value;},set src(value){this.value=value;}}),images=[image(preferred),image(preferred),image('/custom-company.png')],listeners={};
 const context={window:{location:{protocol:'http:'},addEventListener:(name,handler,capture)=>{assert.equal(capture,true);listeners[name]=handler;}},document:{documentElement:{dataset:{}},querySelector:()=>icon,querySelectorAll:()=>images},localStorage:{getItem:()=>null}};
 runInNewContext(readFileSync(new URL('../public/assets/bootstrap.js',import.meta.url),'utf8'),context);
 listeners.error({target:images[2]});assert.equal(attributes.href,preferred);assert.equal(images[0].value,preferred);
 listeners.error({target:images[0]});assert.deepEqual(images.map(item=>item.value),[fallback,fallback,'/custom-company.png']);assert.equal(attributes.href,fallback);assert.equal(attributes.type,'image/png');
 listeners.error({target:images[0]});assert.equal(images[0].value,fallback,'A failed fallback cannot trigger another image request');
});
