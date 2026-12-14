import {googleFontCatalog} from './google-font-catalog.js';
export const formFonts=[...new Set(['sans-serif','serif','monospace','Arial','Verdana','Tahoma','Trebuchet MS','Georgia','Times New Roman','Courier New','Palatino','Garamond','Impact',...googleFontCatalog])];
export {visibleFormFields,routedFormFields} from './form-routing.js';
