const hooks=new Set();
export function registerBeforeSnapshot(hook){hooks.add(hook);}
export function beforeSnapshot(){for(const hook of hooks)hook();}
