const formats = {
  jpg:['jpg','image'], jpeg:['jpg','image'], png:['png','image'], webp:['webp','image'],
  mp4:['mp4','video'], mov:['mov','video']
};
const numeric = new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
const stem = name => name.replace(/\.[^.]+$/,'');
const order = (a,b) => numeric.compare(a.name,b.name);
const fail = message => { throw Error(message); };

function scheduleFromName(name) {
  const date = name.match(/\b(\d{4}-\d{2}-\d{2})[ T_]+(\d{2})[-h:](\d{2})\b/);
  if (!date) return '';
  const value = `${date[1]}T${date[2]}:${date[3]}`;
  const parsed = new Date(value+'Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,16)===value ? value : '';
}

export function planContentFolder(files, room) {
  const groups = new Map(), captions = new Map();
  let size = 0, count = 0;
  for (const file of Array.from(files).sort((a,b)=>numeric.compare(a.webkitRelativePath||a.name,b.webkitRelativePath||b.name))) {
    const path = (file.webkitRelativePath||file.name).split('/');
    const name = path.pop(), folder = path.slice(1).join('/');
    if (name.startsWith('.') || path.some(segment=>segment.startsWith('.'))) continue;
    const ext = name.split('.').at(-1).toLowerCase();
    const alias = folder ? 'folder:'+folder : 'file:'+stem(name);
    if (ext==='txt') {
      if (file.size<=25_000 && (!folder || /^(legenda|caption)\.txt$/i.test(name))) captions.set(alias,file);
      continue;
    }
    const format = formats[ext];
    if (!format) continue;
    const [suffix,type] = format;
    if (!file.size || file.size>(type==='video' ? 150_000_000 : 12_000_000)) fail(`Arquivo vazio ou acima do limite: ${name}`);
    count++; size+=file.size;
    if (count>150 || size>400_000_000) fail('Selecione até 150 mídias e 400 MB por importação.');
    if (!groups.has(alias)) groups.set(alias,{name:folder.split('/').at(-1)||stem(name),files:[],alias});
    groups.get(alias).files.push({file,suffix,type,name});
  }
  if (!groups.size) fail('Nenhuma imagem JPG, PNG, WebP ou vídeo MP4/MOV encontrado.');
  if (groups.size>room) fail('Esta importação ultrapassa o limite de 100 peças por campanha.');
  return [...groups.values()].map(group => {
    if (group.files.length>20) fail(`${group.name} tem mais de 20 mídias. Divida a pasta.`);
    group.files.sort(order);
    const kind = /^stor(y|ies)[\s_-]/i.test(group.name) ? 'story' : group.files.length>1 ? 'carousel' : group.files[0].type==='video' ? 'reel' : 'post';
    return { title:group.name.replace(/[_]+/g,' ').slice(0,150), kind,
      scheduled_at:scheduleFromName(group.name), captionFile:captions.get(group.alias), files:group.files };
  });
}
