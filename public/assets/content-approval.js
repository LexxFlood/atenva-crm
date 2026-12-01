const endpoint = '/api/content-approval';
const types = { post: 'Post', carousel: 'Carrossel', reel: 'Reel', story: 'Story' };
const publishing = { waiting:'Aguardando publicação', claimed:'Preparando mídia', publishing:'Enviando à Meta', published:'Publicado', failed:'Falha na preparação', verify:'Conferir no Instagram' };
const statuses = { pending: 'Pendente', approved: 'Aprovado', changes: 'Ajustes solicitados' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = value => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'Sem data';
const button = (label, data, primary = false) => `<button type="button" class="${primary ? 'primary-button' : 'ghost-button'}" ${data}>${label}</button>`;
const blank = () => ({ title: '', kind: 'post', caption: '', scheduled_at: '', media: [] });
const media = (item, preview = false) => !item ? '<div class="approval-placeholder">Sem mídia</div>' : item.type === 'video'
  ? `<video src="${escape(item.url)}" preload="${preview ? 'none' : 'metadata'}" playsinline ${preview ? 'muted' : 'controls'}></video>`
  : `<img src="${escape(item.url)}" loading="${preview ? 'lazy' : 'eager'}" referrerpolicy="no-referrer" alt="">`;

function showDialog(host, title, html) {
  host.querySelector('dialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'approval-dialog';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<header><h2>${escape(title)}</h2>${button('Fechar', 'data-close')}</header>${html}`;
  host.append(dialog);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  return dialog;
}

function mountCampaign(host, campaign, options = {}) {
  let tab = 'grid', reviewer = '';
  const tabs = { grid: 'Grid', calendar: 'Cronograma', stories: 'Stories', summary: 'Aprovação' };
  const status = piece => `<span class="approval-status" data-status="${piece.status}">${statuses[piece.status]}</span>`;
  function summary() {
    return campaign.pieces.map(piece => `${statuses[piece.status]} · ${piece.title}${piece.feedback ? ' — '+piece.feedback : ''}`).join('\n');
  }
  function render() {
    const { pieces } = campaign;
    const stories = pieces.filter(piece => piece.kind === 'story');
    const arranged = tab === 'grid' ? pieces.filter(piece => piece.kind !== 'story')
      : tab === 'stories' ? stories
      : tab === 'calendar' ? [...pieces].sort((a,b) => (a.scheduled_at || '~').localeCompare(b.scheduled_at || '~')) : pieces;
    host.innerHTML = `<div class="approval-campaign">
      <div class="approval-toolbar">${options.actions?.(campaign) || '<span>Atenva</span>'}</div>
      <header class="approval-profile"><span class="approval-avatar" aria-hidden="true">${escape(campaign.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase())}</span>
      <div><h1>${escape(campaign.name)}</h1>${campaign.profile ? `<p>@${escape(campaign.profile)}</p>` : ''}<p>${escape(campaign.description)}</p></div></header>
      ${stories.length && tab === 'grid' ? `<div class="approval-highlights" aria-label="Stories">${stories.map(piece => `<button type="button" data-piece="${piece.id}"><span>${media(piece.media[0],true)}</span>${escape(piece.title)}</button>`).join('')}</div>` : ''}
      <nav class="approval-tabs" aria-label="Visualização">${Object.entries(tabs).map(([id,label]) => button(label, `data-tab="${id}" aria-pressed="${id===tab}"`)).join('')}</nav>
      <div class="approval-totals" aria-label="Status das peças">${Object.keys(statuses).map(key=>`<span class="approval-status" data-status="${key}">${pieces.filter(piece=>piece.status===key).length} · ${statuses[key]}</span>`).join('')}</div>
      ${tab === 'summary' && pieces.length ? `<div class="approval-toolbar">${button('Copiar resumo','data-copy-summary')}
      ${campaign.whatsapp ? `<a class="primary-button" target="_blank" rel="noopener noreferrer" href="https://wa.me/${campaign.whatsapp}?text=${escape(encodeURIComponent(summary()))}">Enviar resumo pelo WhatsApp</a>` : ''}</div>` : ''}
      <div class="approval-${tab === 'grid' || tab === 'stories' ? tab : 'list'}">${arranged.map(piece => `<button type="button" data-piece="${piece.id}" class="approval-tile">
        ${tab !== 'summary' ? `<span class="approval-thumb">${media(piece.media[0],true)}</span>` : ''}
        <span class="approval-tile-info"><strong>${escape(piece.title)}</strong><small>${types[piece.kind]} · ${date(piece.scheduled_at)}</small>${status(piece)}${tab === 'summary' && piece.feedback ? `<small>${escape(piece.feedback)}</small>` : ''}</span>
      </button>`).join('') || '<p>Nenhuma peça nesta visualização.</p>'}</div><p class="approval-notice" role="status"></p></div>`;
    host.querySelectorAll('[data-tab]').forEach(el => el.onclick = () => {
      tab = el.dataset.tab; render(); host.querySelector(`[data-tab="${tab}"]`).focus();
    });
    host.querySelectorAll('[data-piece]').forEach(el => el.onclick = () => open(el.dataset.piece));
    host.querySelector('[data-copy-summary]')?.addEventListener('click', () => copy(summary()));
    options.bind?.(campaign, copy);
  }
  async function copy(value) {
    try { await navigator.clipboard.writeText(value); host.querySelector('.approval-notice').textContent = 'Copiado.'; }
    catch { host.querySelector('.approval-notice').textContent = 'Não foi possível copiar automaticamente.'; }
  }
  function open(id) {
    const piece = campaign.pieces.find(item => item.id === id);
    const dialog = showDialog(host, piece.title, `<div class="approval-detail"><section data-gallery></section><section>
      <p>${types[piece.kind]} · ${date(piece.scheduled_at)}</p>${status(piece)}
      ${campaign.publish_account && piece.status==='approved' ? `<p>${publishing[piece.publish_state] || ''}</p><p>${escape(piece.publish_error)}</p>` : ''}
      <p class="approval-caption">${escape(piece.caption)}</p>
      ${options.review ? `<form data-review><label>Seu nome<input name="reviewer" value="${escape(reviewer)}" maxlength="100" required></label>
      <label>Comentário<textarea name="feedback" maxlength="2000">${escape(piece.feedback)}</textarea></label>
      <div class="approval-toolbar"><button class="primary-button" name="status" value="approved">Aprovar</button><button class="ghost-button" name="status" value="changes">Solicitar ajustes</button></div>
      <p role="status" data-feedback></p></form>` : `<p>${escape(piece.reviewer)}${piece.feedback ? ' · '+escape(piece.feedback) : ''}</p>`}</section></div>`);
    let slide = 0;
    const gallery = dialog.querySelector('[data-gallery]');
    function showSlide() {
      gallery.innerHTML = `${media(piece.media[slide])}${piece.media.length > 1 ? `<div class="approval-toolbar">${button('Anterior','data-prev')}<span>${slide+1}/${piece.media.length}</span>${button('Próxima','data-next')}</div>` : ''}`;
      gallery.querySelector('[data-prev]')?.addEventListener('click', () => { slide = (slide + piece.media.length - 1) % piece.media.length; showSlide(); gallery.querySelector('[data-prev]').focus(); });
      gallery.querySelector('[data-next]')?.addEventListener('click', () => { slide = (slide + 1) % piece.media.length; showSlide(); gallery.querySelector('[data-next]').focus(); });
    }
    showSlide();
    let touchStart;
    gallery.addEventListener('touchstart', event => { touchStart = event.touches[0]?.clientX; }, {passive:true});
    gallery.addEventListener('touchend', event => {
      const delta = event.changedTouches[0]?.clientX-touchStart;
      if (piece.media.length < 2 || !Number.isFinite(delta) || Math.abs(delta)<48) return;
      slide = (slide + (delta<0 ? 1 : -1) + piece.media.length) % piece.media.length;
      showSlide();
    }, {passive:true});
    const form = dialog.querySelector('form');
    if (form) form.onsubmit = async event => {
      event.preventDefault();
      const values = new FormData(form);
      const decision = event.submitter?.value || 'approved';
      reviewer = String(values.get('reviewer')).trim();
      const feedback = form.querySelector('[data-feedback]');
      form.querySelectorAll('button').forEach(el => el.disabled = true);
      try {
        campaign = await options.review({ id, status: decision, reviewer, feedback: values.get('feedback'), revision: campaign.revision });
        dialog.close(); render();
        host.querySelector(`[data-piece="${id}"]`)?.focus();
        host.querySelector('.approval-notice').textContent = 'Decisão salva.';
      } catch (error) {
        feedback.textContent = error.status === 409 ? 'A campanha mudou. Atualize a página antes de tentar novamente.' : error.message;
        form.querySelectorAll('button').forEach(el => el.disabled = false);
      }
    };
  }
  render();
}

export async function showPublicContentApproval(token) {
  document.querySelectorAll('body > *').forEach(el => { if (el.tagName !== 'SCRIPT') el.hidden = true; });
  const meta = document.createElement('meta');
  meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.append(meta);
  const robots = document.createElement('meta');
  robots.name = 'robots'; robots.content = 'noindex, nofollow'; document.head.append(robots);
  const host = document.createElement('main');
  host.className = 'approval-public';
  document.body.append(host);
  host.textContent = 'Carregando campanha…';
  async function request(body) {
    const response = await fetch('/api/public/content-approval/'+token, body ? { method: 'POST', headers: {'Content-Type':'application/json'}, body:JSON.stringify(body) } : {});
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || 'Campanha indisponível.'), {status:response.status});
    return data;
  }
  try {
    const campaign = await request();
    document.title = campaign.name+' · Atenva';
    mountCampaign(host, campaign, { review: request });
  } catch (error) {
    host.textContent = error.message;
  }
}

export async function renderContentApproval(host, { api, isCurrent, user, openInstagram, initialRead }) {
  const result=initialRead?await initialRead:{value:await api(endpoint,{dedupe:false})};
  if (!isCurrent()) return;
  if(result.error)throw result.error;
  const {campaigns,instagram,uploads}=result.value;
  const canEdit = user.isMaster || ['owner','admin','manager'].includes(user.companyRole || user.role);
  const refresh = () => renderContentApproval(host, { api, isCurrent, user, openInstagram });
  const canConnect = user.isMaster || ['owner','admin'].includes(user.companyRole || user.role);
  host.innerHTML = `<section class="approval-campaign">
    <header class="approval-toolbar"><h2>Aprovação de conteúdo</h2>${canEdit ? button('Nova campanha','data-create',true) : ''}</header>
    ${instagram ? `<p>Instagram conectado · @${escape(instagram)}</p>` : '<p>Instagram profissional não conectado.</p>'}
    ${canConnect ? button(instagram ? 'Gerenciar Instagram' : 'Conectar Instagram','data-instagram') : ''}
    <div class="approval-list">${campaigns.map(row=>button(escape(row.name),`data-campaign="${row.id}"`)).join('') || '<p>Nenhuma campanha cadastrada.</p>'}</div><p class="approval-notice" role="status"></p></section>`;
  const handle = async action => {
    try { await action(); } catch (error) {
      if (isCurrent()) {
        const notice = host.querySelector('.approval-notice');
        if (notice) notice.textContent = error.message;
      }
    }
  };
  host.querySelectorAll('[data-campaign]').forEach(el => el.onclick = () => handle(async () => {
    const campaign = await api(endpoint+'/'+el.dataset.campaign, { dedupe: false });
    if (isCurrent()) view(campaign);
  }));
  host.querySelector('[data-instagram]')?.addEventListener('click', () => handle(openInstagram));
  host.querySelector('[data-create]')?.addEventListener('click', () => edit({ name:'', profile:instagram, description:'', whatsapp:'', pieces:[] }));
  function view(campaign) {
    const link = campaign.share_token ? location.origin+'/aprovar/'+campaign.share_token : '';
    mountCampaign(host, campaign, {
      actions: () => button('Campanhas','data-back') + (canEdit ? button('Editar campanha','data-edit') + (instagram || campaign.publish_account ? button(campaign.publish_account?'Desativar publicação automática':'Ativar publicação automática','data-auto-publish') : '') +
        (link ? button('Copiar link','data-copy-link',true) + button('Desativar link','data-disable-link') : button('Gerar link de aprovação','data-enable-link',true)) : '') +
        (link && campaign.whatsapp ? `<a class="ghost-button" target="_blank" rel="noopener noreferrer" href="https://wa.me/${campaign.whatsapp}?text=${escape(encodeURIComponent('Olá! Segue o conteúdo para aprovação: '+link))}">Compartilhar pelo WhatsApp</a>` : ''),
      bind: (_, copy) => {
        if (link) {
          const field = document.createElement('input');
          field.type = 'url'; field.readOnly = true; field.value = link;
          field.className = 'approval-link'; field.setAttribute('aria-label','Link de aprovação');
          host.querySelector('.approval-toolbar').after(field);
          field.onfocus = () => field.select();
        }
        host.querySelector('[data-back]').onclick = () => handle(refresh);
        host.querySelector('[data-edit]')?.addEventListener('click', () => edit(campaign));
        host.querySelector('[data-auto-publish]')?.addEventListener('click', () => {
          const enabled = !campaign.publish_account;
          const dialog = showDialog(host, enabled ? 'Ativar publicação automática' : 'Desativar publicação automática',
            `<p>${enabled ? `Peças aprovadas antes do horário serão enviadas ao Instagram @${escape(instagram)}. O cronograma usa o horário de Brasília. A conta precisa da permissão de publicação da Meta.` : 'As próximas peças desta campanha deixam de ser enviadas automaticamente.'}</p>
            ${button('Confirmar','data-confirm',true)}<p class="approval-notice" role="status"></p>`);
          dialog.querySelector('[data-confirm]').onclick = async event => {
            if (!isCurrent()) return;
            const control = event.currentTarget;
            control.disabled = true;
            try {
              const updated = await api(endpoint+'/'+campaign.id+'/publish', { method:'POST', body:{ enabled, revision:campaign.revision } });
              if (isCurrent()) { dialog.close(); view(updated); }
            } catch (error) { dialog.querySelector('.approval-notice').textContent = error.message; }
            finally { control.disabled = false; }
          };
        });
        host.querySelector('[data-copy-link]')?.addEventListener('click', () => copy(link));
        for (const [selector, enabled] of [['[data-enable-link]',true],['[data-disable-link]',false]]) {
          const control = host.querySelector(selector);
          if (control) control.onclick = () => handle(async () => {
            if (!isCurrent()) return;
            control.disabled = true;
            try {
              const updated = await api(endpoint+'/'+campaign.id+'/share', { method:'POST', body:{ enabled, revision:campaign.revision } });
              if (isCurrent()) view(updated);
            } finally { control.disabled = false; }
          });
        }
      }
    });
  }
  function edit(campaign) {
    const draft = structuredClone(campaign.pieces);
    const dialog = showDialog(host, campaign.id ? 'Editar campanha' : 'Nova campanha', `<form data-editor>
      <label>Nome da campanha<input name="name" required maxlength="120" value="${escape(campaign.name)}"></label>
      <label>Perfil do Instagram<input name="profile" maxlength="60" value="${escape(campaign.profile)}"></label>
      <label>Mensagem para o cliente<textarea name="description" maxlength="1500">${escape(campaign.description)}</textarea></label>
      <label>WhatsApp da agência, com DDI<input name="whatsapp" type="tel" maxlength="40" value="${escape(campaign.whatsapp)}"></label>
      ${uploads ? `<section class="approval-import"><label>Importar pasta de artes<input type="file" webkitdirectory multiple data-folder></label>
      <label>Selecionar arquivos<input type="file" accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.txt" multiple data-files></label>
      <small>Arquivos soltos viram peças individuais. Cada subpasta reúne as mídias de uma peça. Comece o nome da pasta com “Story” para criar uma sequência de Stories. Use legenda.txt dentro da pasta ou um .txt com o mesmo nome de uma arte solta.</small></section>` : '<p>O envio de arquivos está temporariamente indisponível. Você pode adicionar mídias por links HTTPS.</p>'}
      <label>Importar peças de um JSON<input type="file" accept=".json,application/json" data-import></label>
      <details><summary>Formato do arquivo</summary><p>Use uma lista de peças com title, kind, scheduled_at, caption e media. Cada mídia deve ter type (image ou video) e url HTTPS.</p></details>
      <div data-pieces></div>${button('Adicionar peça','data-add')}
      <p class="approval-notice" role="alert"></p><button class="primary-button" type="submit">Salvar campanha</button></form>`);
    const form = dialog.querySelector('form'), section = form.querySelector('[data-pieces]');
    const sync = () => section.querySelectorAll('fieldset').forEach((row,index) => {
      const value = name => row.querySelector(`[name="${name}"]`).value;
      Object.assign(draft[index], { title:value('title'), kind:value('kind'), scheduled_at:value('scheduled_at'), caption:value('caption'),
        media:[...row.querySelectorAll('[data-media-row]')].map(item=>item.dataset.asset
          ? {type:item.dataset.type,asset:item.dataset.asset} : { type:item.querySelector('select').value, url:item.querySelector('input').value }) });
    });
    function draw() {
      section.innerHTML = draft.map((piece,index)=>`<fieldset data-index="${index}"><legend>Peça ${index+1}</legend>
        <div class="approval-toolbar">${button('Subir',`data-move="-1" ${index===0?'disabled':''}`)}${button('Descer',`data-move="1" ${index===draft.length-1?'disabled':''}`)}${button('Remover peça','data-remove')}</div>
        <label>Título<input name="title" maxlength="150" required value="${escape(piece.title)}"></label>
        <label>Formato<select name="kind">${Object.entries(types).map(([key,label])=>`<option value="${key}" ${piece.kind===key?'selected':''}>${label}</option>`).join('')}</select></label>
        <label>Data e hora (Brasília)<input type="datetime-local" name="scheduled_at" value="${escape(piece.scheduled_at)}"></label>
        <label>Legenda<textarea name="caption" maxlength="5000">${escape(piece.caption)}</textarea></label>
        ${piece.media.map((item,i)=>item.asset ? `<div data-media-row data-asset="${escape(item.asset)}" data-type="${item.type}" class="approval-toolbar"><span>${item.type==='video'?'Vídeo enviado':'Imagem enviada'}</span>${button('Remover',`data-remove-media="${i}"`)}</div>` : `<div data-media-row class="approval-media-input"><label>Tipo<select><option value="image">Imagem</option><option value="video" ${item.type==='video'?'selected':''}>Vídeo</option></select></label><label>Link direto HTTPS<input type="url" required maxlength="2048" value="${escape(item.url)}"></label>${button('Remover',`data-remove-media="${i}"`)}</div>`).join('')}
        ${button('Adicionar mídia',`data-add-media ${piece.media.length>=20?'disabled':''}`)}</fieldset>`).join('');
      form.querySelector('[data-add]').disabled = draft.length >= 100;
    }
    const controller = new AbortController();
    dialog.addEventListener('close',()=>controller.abort(),{once:true});
    let importing = false;
    async function importFiles(event) {
      const input = event.currentTarget, files = [...input.files];
      if (!files.length || importing) return;
      const notice = form.querySelector('.approval-notice');
      const submit = form.querySelector('[type=submit]');
      importing = true; submit.disabled = true;
      try {
        const {planContentFolder} = await import('./content-folder-import.js');
        const groups = planContentFolder(files, 100-draft.length);
        const total = groups.reduce((sum,group)=>sum+group.files.length,0);
        let uploaded = 0;
        for (const group of groups) {
          const assets = [];
          for (const item of group.files) {
            if (!isCurrent() || !dialog.open) return;
            notice.textContent = `Enviando arquivo ${uploaded+1} de ${total}…`;
            const pathname = `approval/${user.companyId}/${crypto.randomUUID()}.${item.suffix}`;
            const grant = await api('/api/content-media/upload',{method:'POST',body:{pathname,size:item.file.size},signal:controller.signal});
            const response = await fetch(grant.url,{method:'PUT',headers:grant.headers,body:item.file,signal:controller.signal,credentials:'omit'});
            if (!response.ok) throw Error(`Não foi possível enviar ${item.name}. As peças já importadas continuam no editor.`);
            assets.push({type:item.type,asset:pathname}); uploaded++;
          }
          const caption = group.captionFile ? (await group.captionFile.text()).trim().slice(0,5000) : '';
          if (!isCurrent() || !dialog.open) return;
          sync();
          draft.push({title:group.title,kind:group.kind,scheduled_at:group.scheduled_at,caption,media:assets});
          draw();
        }
        notice.textContent = `${groups.length} peças importadas. Confira a ordem e salve a campanha.`;
      } catch (error) {
        if (!controller.signal.aborted) notice.textContent = error.message;
      } finally { importing = false; submit.disabled = false; input.value = ''; }
    }
    for (const input of form.querySelectorAll('[data-folder],[data-files]')) input.onchange = importFiles;
    form.querySelector('[data-import]').onchange = async event => {
      const input = event.currentTarget, file = input.files[0];
      if (!file) return;
      const notice = form.querySelector('.approval-notice');
      try {
        if (file.size > 1_000_000) throw Error('O arquivo excede 1 MB.');
        const items = JSON.parse(await file.text());
        if (importing) throw Error('Aguarde o envio da pasta.');
        if (!Array.isArray(items) || !items.length || draft.length+items.length>100) throw Error('Importe uma lista com até 100 peças no total.');
        const prepared = items.map(item => {
          if (!item || typeof item.title!=='string' || !item.title.trim() || !Object.hasOwn(types,item.kind) || !Array.isArray(item.media) || item.media.length>20) throw Error('Confira o título, o formato e a lista de mídias de cada peça.');
          const media = item.media.map(asset => {
            if (!asset || !['image','video'].includes(asset.type) || typeof asset.url!=='string' || !asset.url.startsWith('https://')) throw Error('Use links HTTPS diretos para as mídias.');
            return {type:asset.type,url:asset.url};
          });
          return {...blank(),title:item.title,kind:item.kind,scheduled_at:typeof item.scheduled_at==='string'?item.scheduled_at:'',caption:typeof item.caption==='string'?item.caption:'',media};
        });
        if (!dialog.open || !isCurrent()) return;
        sync(); draft.push(...prepared); draw();
        notice.textContent = `${prepared.length} peças importadas. Salve a campanha para confirmar.`;
      } catch (error) { notice.textContent = error.message; }
      finally { input.value = ''; }
    };
    form.onclick = event => {
      const control = event.target.closest('button[type=button]');
      if (!control) return;
      sync();
      const index = Number(control.closest('fieldset')?.dataset.index);
      if (control.hasAttribute('data-add')) draft.push(blank());
      else if (control.hasAttribute('data-remove')) draft.splice(index,1);
      else if (control.hasAttribute('data-add-media')) draft[index].media.push({ type:'image', url:'' });
      else if (control.hasAttribute('data-remove-media')) draft[index].media.splice(Number(control.dataset.removeMedia),1);
      else if (control.dataset.move) {
        const target = index + Number(control.dataset.move);
        [draft[index],draft[target]] = [draft[target],draft[index]];
      } else return;
      draw();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!isCurrent() || importing) return;
      sync();
      const body = Object.fromEntries(['name','profile','description','whatsapp'].map(name=>[name,form.elements.namedItem(name).value]));
      const submit = form.querySelector('[type=submit]');
      submit.disabled = true;
      try {
        const saved = await api(campaign.id ? endpoint+'/'+campaign.id : endpoint, {
          method:campaign.id?'PUT':'POST', body:{ ...body, pieces:draft, revision:campaign.revision }
        });
        if (isCurrent()) { dialog.close(); view(saved); }
      } catch (error) {
        form.querySelector('.approval-notice').textContent = error.message;
      } finally { submit.disabled = false; }
    };
    draw();
  }
}
