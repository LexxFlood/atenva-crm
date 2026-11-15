// Use the visible viewport when a phone keyboard occupies part of the screen.
export function bindMobileViewport(win=window,doc=document){
 const update=()=>{if(win.innerWidth<=820){const height=Math.round(win.visualViewport?.height||win.innerHeight);doc.documentElement.style.setProperty('--mobile-viewport-height',`${height}px`);}else doc.documentElement.style.removeProperty('--mobile-viewport-height');};
 win.addEventListener('resize',update,{passive:true});win.visualViewport?.addEventListener('resize',update,{passive:true});update();
 return ()=>{win.removeEventListener('resize',update);win.visualViewport?.removeEventListener('resize',update);doc.documentElement.style.removeProperty('--mobile-viewport-height');};
}
