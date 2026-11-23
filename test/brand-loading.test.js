import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';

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

test('the browser tab and visible default brand share one cacheable PNG URL',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),icon=html.match(/<link rel="icon"[^>]*href="([^"]+)"/)[1],apple=html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/)[1];
 assert.equal(icon,'/assets/atenva-mark-green.png');assert.equal(apple,icon);assert.ok(html.includes(`class="brand-mark-image" src="${icon}"`));
});
