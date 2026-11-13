const playerBindings=new WeakMap(),activePlayers=new Set();
let preferredRate=1;try{const stored=Number(localStorage.getItem('atenva:voice-playback-rate'));if([1,1.5,2].includes(stored))preferredRate=stored;}catch{}
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const voiceIcons={play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" fill="currentColor"/></svg>',pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/></svg>',send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 19 9-19 9 3-8 10-1-10-1Z" fill="currentColor"/></svg>',trash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 9v8m4-8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'};
export const voiceTime=value=>{const seconds=Math.max(0,Math.floor(Number(value)||0));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};
const rateLabel=rate=>`${String(rate).replace('.',',')}x`;
export function voicePlayerHtml(source,{duration=0,waveform=[],remote=false}={}){
 const streamed=/^\/api\/conversations\/\d+\/messages\/\d+\/media\?binary=1&company=[a-z0-9-]+(?:&[a-z_]+=[a-z0-9.-]+)*$/.test(String(source||''));
 const valid=streamed||/^data:audio\/[a-z0-9.+-]+(?:;codecs=[a-z0-9., -]+)?;base64,[A-Za-z0-9+/=]+$/i.test(String(source||''));
 if(!valid&&!remote)return '<span class="chat-media-help">Áudio indisponível para reprodução.</span>';
 const realWave=waveform.length===40,samples=realWave?waveform:Array(40).fill(8);
 return `<div class="wa-voice-player" role="group" aria-label="Mensagem de voz" data-duration="${Math.max(0,Number(duration)||0)}" data-waveform-ready="${realWave}"><audio preload="none"${valid?` src="${escape(source)}"`:''}></audio><button type="button" class="voice-play" data-voice-play${!valid?' data-load-media':''} aria-label="${valid?'Reproduzir áudio':'Baixar e reproduzir áudio'}">${voiceIcons.play}</button><div class="voice-player-center"><div class="voice-player-track"><div class="voice-waveform" aria-hidden="true">${samples.map(value=>`<i style="height:${Math.max(6,Math.min(100,Number(value)||0))}%"></i>`).join('')}</div><input type="range" min="0" max="1000" value="0" step="1" aria-label="Progresso do áudio" aria-valuetext="0:00 de ${voiceTime(duration)}"></div><div class="voice-player-caption"><time>${voiceTime(duration)}</time><span class="voice-player-status" role="status"></span></div></div><button type="button" class="voice-speed" title="Alterar velocidade de reprodução" aria-label="Velocidade de reprodução: ${rateLabel(preferredRate)}. Alterar velocidade">${rateLabel(preferredRate)}</button></div>`;
}
export function bindVoicePlayers(root){
 const disposers=[];if(!root)return ()=>{};
 root.querySelectorAll('.wa-voice-player').forEach(player=>{
  const existing=playerBindings.get(player);if(existing){disposers.push(existing);return;}
  const audio=player.querySelector('audio'),play=player.querySelector('[data-voice-play]'),seek=player.querySelector('input'),time=player.querySelector('time'),speed=player.querySelector('.voice-speed'),status=player.querySelector('.voice-player-status'),bars=[...player.querySelectorAll('.voice-waveform i')];
  let disposed=false,analysed=false;
  const duration=()=>Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:Number(player.dataset.duration)||0;
  const updateRate=()=>{audio.playbackRate=preferredRate;audio.preservesPitch=true;speed.textContent=rateLabel(preferredRate);speed.setAttribute('aria-label',`Velocidade de reprodução: ${rateLabel(preferredRate)}. Alterar velocidade`);};
  const update=()=>{const total=duration(),position=audio.currentTime||0,progress=total?Math.min(1,position/total):0;
   time.textContent=voiceTime(position>0&&!audio.ended?position:total);seek.value=String(progress*1000);seek.disabled=!audio.hasAttribute('src');seek.setAttribute('aria-valuetext',`${voiceTime(position)} de ${voiceTime(total)}`);player.style.setProperty('--voice-progress',`${progress*100}%`);bars.forEach((bar,index)=>bar.classList.toggle('is-played',index<progress*bars.length));
   play.innerHTML=audio.paused?voiceIcons.play:voiceIcons.pause;play.setAttribute('aria-label',!audio.hasAttribute('src')?'Baixar e reproduzir áudio':audio.paused?'Reproduzir áudio':'Pausar áudio');player.classList.toggle('is-playing',!audio.paused);
  };
  async function analyse(){
   if(analysed||player.dataset.waveformReady==='true'||!audio.src||!audio.getAttribute('src')?.startsWith('data:'))return;analysed=true;
   let context;
   try{
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Context)return;
    const raw=atob(audio.getAttribute('src').split(',')[1]),data=Uint8Array.from(raw,char=>char.charCodeAt(0)).buffer;if(disposed)return;
    context=new Context();const buffer=await context.decodeAudioData(data);if(disposed)return;
    const channel=buffer.getChannelData(0),chunk=Math.max(1,Math.floor(channel.length/40)),levels=[];
    for(let i=0;i<40;i++){let energy=0,count=0;const end=Math.min(channel.length,(i+1)*chunk),step=Math.max(1,Math.floor(chunk/200));for(let j=i*chunk;j<end;j+=step){energy+=channel[j]*channel[j];count++;}levels.push(Math.sqrt(energy/Math.max(count,1)));}
    const peak=Math.max(...levels,.0001);bars.forEach((bar,i)=>bar.style.height=`${Math.max(6,levels[i]/peak*100)}%`);player.dataset.waveformReady='true';player.dataset.duration=String(buffer.duration);update();
   }catch{/* Playback remains available when waveform decoding is unsupported. */}finally{context?.close().catch(()=>{});}
  }
  play.onclick=async()=>{if(!audio.hasAttribute('src'))return;if(audio.paused){for(const other of activePlayers)if(other!==audio)other.pause();try{status.textContent='';updateRate();await audio.play();analyse();}catch(error){if(error.name==='AbortError'){status.textContent='';update();return;}status.textContent=error.name==='NotAllowedError'?'Toque em reproduzir para ouvir.':'Carregando versão compatível…';if(error.name!=='NotAllowedError')player.dispatchEvent(new CustomEvent('voice-playback-error',{bubbles:true}));return;}}else audio.pause();update();};
  seek.oninput=()=>{const total=duration();if(total)try{audio.currentTime=Number(seek.value)/1000*total;update();}catch{}};
  speed.onclick=()=>{preferredRate=preferredRate===1?1.5:preferredRate===1.5?2:1;try{localStorage.setItem('atenva:voice-playback-rate',String(preferredRate));}catch{}for(const current of activePlayers){current.playbackRate=preferredRate;const button=current.closest('.wa-voice-player')?.querySelector('.voice-speed');if(button){button.textContent=rateLabel(preferredRate);button.setAttribute('aria-label',`Velocidade de reprodução: ${rateLabel(preferredRate)}. Alterar velocidade`);}}};
  const stopOthers=()=>{for(const other of activePlayers)if(other!==audio)other.pause();};
  audio.addEventListener('play',stopOthers);for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','ended'])audio.addEventListener(event,update);
  activePlayers.add(audio);updateRate();update();
  const dispose=()=>{disposed=true;audio.pause();activePlayers.delete(audio);audio.removeEventListener('play',stopOthers);for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','ended'])audio.removeEventListener(event,update);play.onclick=seek.oninput=speed.onclick=null;playerBindings.delete(player);};playerBindings.set(player,dispose);disposers.push(dispose);
 });return ()=>disposers.forEach(dispose=>dispose());
}

export function disposeVoicePlayers(root){for(const player of root.querySelectorAll('.wa-voice-player'))playerBindings.get(player)?.();}

