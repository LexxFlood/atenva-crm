import {googleFontCatalog,googleFontWeights} from './google-font-catalog.js';
const loaded=new Set();
export function loadFormFont(font){
 if(!googleFontCatalog.includes(font)||loaded.has(font))return;
 loaded.add(font);const link=document.createElement('link');link.rel='stylesheet';link.href=`https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g,'+')}:wght@${(googleFontWeights[font]||[400]).join(';')}&display=swap`;document.head.append(link);
}
