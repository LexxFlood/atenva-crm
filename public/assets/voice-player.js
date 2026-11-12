const playerBindings=new WeakMap();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const voiceIcons={play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z" fill="currentColor"/></svg>',pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/></svg>',send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 19 9-19 9 3-8 10-1-10-1Z" fill="currentColor"/></svg>',trash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 9v8m4-8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'};
export const voiceTime=value=>{const seconds=Math.max(0,Math.floor(Number(value)||0));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};
export function voicePlayerHtml(source,{duration=0,waveform=[]}={}){
 if(!/^data:audio\/[a-z0-9.+-]+(?:;codecs=[a-z0-9., -]+)?;base64,[A-Za-z0-9+/=]+$/i.test(String(source||'')))return '<span class="chat-media-help">Áudio indisponível para reprodução.</span>';
 const samples=waveform.length===40?waveform:Array(40).fill(8);
 return `<div class="wa-voice-player" data-duration="${Number(duration)||0}"><audio preload="metadata" src="${escape(source)}"></audio><button type="button" data-voice-play aria-label="Reproduzir áudio">${voiceIcons.play}</button><div class="voice-player-track"><div class="voice-waveform" aria-hidden="true">${samples.map(value=>`<i style="height:${Math.max(6,Math.min(100,Number(value)||0))}%"></i>`).join('')}</div><input type="range" min="0" max="1000" value="0" aria-label="Progresso do áudio"></div><time>${voiceTime(duration)}</time><button type="button" class="voice-speed" aria-label="Velocidade de reprodução: 1x">1x</button></div>`;
}
export function bindVoicePlayers(root){
 const disposers=[];
 root.querySelectorAll('.wa-voice-player').forEach(player=>{
  const existing=playerBindings.get(player);if(existing){disposers.push(existing);return;}
  const audio=player.querySelector('audio'),play=player.querySelector('[data-voice-play]'),seek=player.querySelector('input'),time=player.querySelector('time'),speed=player.querySelector('.voice-speed');let rate=1;
  const duration=()=>Number.isFinite(audio.duration)?audio.duration:Number(player.dataset.duration)||0;
  const update=()=>{const total=duration(),position=audio.currentTime||0;time.textContent=voiceTime(position>0&&!audio.ended?position:total);seek.value=String(total?Math.min(1000,position/total*1000):0);player.style.setProperty('--voice-progress',`${Number(seek.value)/10}%`);play.innerHTML=audio.paused?voiceIcons.play:voiceIcons.pause;play.setAttribute('aria-label',audio.paused?'Reproduzir áudio':'Pausar áudio');};
  play.onclick=async()=>{if(audio.paused){try{await audio.play();}catch{time.textContent='Indisponível';play.setAttribute('aria-label','Áudio indisponível');return;}}else audio.pause();update();};
  seek.oninput=()=>{const total=duration();if(total)try{audio.currentTime=Number(seek.value)/1000*total;}catch{}};
  speed.onclick=()=>{rate=rate===1?1.5:rate===1.5?2:1;audio.playbackRate=rate;speed.textContent=`${rate}x`;speed.setAttribute('aria-label',`Velocidade de reprodução: ${rate}x`);};
  for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','ended'])audio.addEventListener(event,update);
  const dispose=()=>{audio.pause();for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','ended'])audio.removeEventListener(event,update);play.onclick=seek.oninput=speed.onclick=null;playerBindings.delete(player);};playerBindings.set(player,dispose);disposers.push(dispose);
 });return ()=>disposers.forEach(dispose=>dispose());
}
