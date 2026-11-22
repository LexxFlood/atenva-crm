export function taskActivityPresentation(summary={},now=Date.now()){
 const total=Number(summary.total)||0,pending=Number(summary.pending)||0,completed=Number(summary.completed)||0;
 const overdue=Math.max(Number(summary.overdue)||0,pending&&summary.next_due_at&&Date.parse(summary.next_due_at)<Number(now)?1:0);
 if(!pending)return {state:'none',label:completed?'Todas as tarefas concluídas; nenhuma tarefa pendente':total?'Nenhuma tarefa pendente':'Nenhuma tarefa criada'};
 if(overdue)return {state:'overdue',label:`${overdue} tarefa${overdue===1?' atrasada':'s atrasadas'}`};
 return {state:'on-track',label:`${pending} tarefa${pending===1?' pendente':'s pendentes'} em dia`};
}
