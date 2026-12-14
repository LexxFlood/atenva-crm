export const workspaceRoutes={'padock-orders':'pedidos','padock-quotes':'orcamentos','padock-clients':'clientes','padock-finance':'financeiro','padock-fiscal':'notas-fiscais','padock-print':'ordens-producao',overview:'inicio',inbox:'conversas',email:'email',pipeline:'funis',qualification:'relatorios',contacts:'contatos','content-approval':'aprovacao-conteudo',forms:'formularios',automations:'automacoes',tasks:'agenda',agent:'agente',knowledge:'conhecimento','meta-ads':'canais',meta:'integracoes',administration:'configuracoes-da-conta','platform-administration':'administracao-atenva',support:'suporte'};
export function restoredWorkspaceView(hash,saved,canAdmin=false,{canPlatform=false,hasCompany=true}={}){
 let name;try{name=decodeURIComponent(String(hash||'').replace(/^#/,''));}catch{name='';}
 const fromHash=name==='insights'?'qualification':name==='administracao'?'administration':Object.keys(workspaceRoutes).find(key=>workspaceRoutes[key]===name||key===name);
 const allowed=view=>Object.hasOwn(workspaceRoutes,view)&&(view==='platform-administration'?canPlatform:hasCompany&&(view!=='administration'||canAdmin));
 return allowed(fromHash)?fromHash:allowed(saved)?saved:!hasCompany&&canPlatform?'platform-administration':'overview';
}

