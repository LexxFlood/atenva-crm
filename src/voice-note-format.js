const crcTable=Uint32Array.from({length:256},(_,index)=>{let value=index<<24;for(let bit=0;bit<8;bit++)value=value&0x80000000?(value<<1)^0x04c11db7:value<<1;return value>>>0;});
const invalid=()=>Object.assign(new Error('A mensagem de voz está incompleta ou incompatível. Grave novamente antes de enviar.'),{statusCode:400,code:'INVALID_WHATSAPP_VOICE_NOTE'});
// Check the complete Ogg stream, not just the codec signature at its beginning.
export function assertVoiceNoteFormat(bytes,mimeType){
 const type=String(mimeType||'').split(';')[0].trim().toLowerCase(),head=bytes.indexOf(Buffer.from('OpusHead'));
 if(type!=='audio/ogg'||head<0||head>64||bytes[head+8]!==1||bytes[head+9]!==1)throw invalid();
 let offset=0,sequence=0,serial=null,ended=false,previous=0n;
 while(offset<bytes.length){
  if(ended||offset+27>bytes.length||bytes.toString('ascii',offset,offset+4)!=='OggS'||bytes[offset+4]!==0)throw invalid();
  const count=bytes[offset+26],headerEnd=offset+27+count;if(headerEnd>bytes.length)throw invalid();
  let length=27+count;for(let i=offset+27;i<headerEnd;i++)length+=bytes[i];if(offset+length>bytes.length)throw invalid();
  const stream=bytes.readUInt32LE(offset+14),page=bytes.readUInt32LE(offset+18),flags=bytes[offset+5];
  if(serial===null){serial=stream;if(!(flags&2))throw invalid();}else if(stream!==serial||flags&2)throw invalid();
  if(page!==sequence++)throw invalid();
  let crc=0;for(let i=0;i<length;i++){const byte=i>=22&&i<=25?0:bytes[offset+i];crc=((crc<<8)^crcTable[((crc>>>24)^byte)&255])>>>0;}
  if(crc!==bytes.readUInt32LE(offset+22))throw invalid();
  const granule=bytes.readBigUInt64LE(offset+6);if(granule!==0xffffffffffffffffn){if(granule<previous)throw invalid();previous=granule;}
  ended=Boolean(flags&4);offset+=length;
 }
 if(!ended||previous<=BigInt(bytes.readUInt16LE(head+10))||!bytes.includes(Buffer.from('OpusTags')))throw invalid();
}
