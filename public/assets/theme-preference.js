export function readThemePreference(storage,userId) {
  if(!userId)return null;
  try{const value=JSON.parse(storage.getItem(`atenva:user-theme:${userId}`)||'null');return value&&['light','dark'].includes(value.theme)?{theme:value.theme,pending:value.pending===true,revision:String(value.revision||'')}:null;}catch{return null;}
}
export function writeThemePreference(storage,userId,theme,pending=false,revision='') {
  if(!userId||!['light','dark'].includes(theme))return;
  try{storage.setItem(`atenva:user-theme:${userId}`,JSON.stringify({theme,pending,revision}));}catch{}
}
export function preferredTheme(user,local,systemDark=false) {
  if(local?.pending)return local.theme;
  if(['light','dark'].includes(user?.themePreference))return user.themePreference;
  if(local)return local.theme;
  return user?.companyThemeMode==='system'?(systemDark?'dark':'light'):user?.companyThemeMode==='dark'?'dark':'light';
}
