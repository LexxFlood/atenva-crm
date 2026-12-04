import test from 'node:test';
import assert from 'node:assert/strict';
import {newChatbotGraph,chatbotPorts,connectChatbotNodes,removeChatbotNode,chatbotNodeSize,resizeChatbotNode,chatbotDelaySeconds,chatbotDelayControl} from '../public/assets/chatbots-workspace.js';

test('new chatbot is a graph with one start and explicit text/end edges, without activation or side effects',()=>{
 const graph=newChatbotGraph();assert.equal(graph.version,1);assert.equal(graph.nodes.length,3);assert.equal(graph.nodes.filter(node=>node.type==='start').length,1);assert.equal(graph.start_node_id,graph.nodes.find(node=>node.type==='start').id);
 assert.deepEqual(graph.edges,[{source:graph.nodes[0].id,target:graph.nodes[1].id},{source:graph.nodes[1].id,target:graph.nodes[2].id}]);assert.ok(graph.nodes.every(node=>Number.isFinite(node.position.x)&&Number.isFinite(node.position.y)));assert.ok(graph.nodes.every(node=>/^[a-zA-Z0-9_-]{1,40}$/.test(node.id)),'Client-created identifiers must satisfy the persisted graph contract');assert.notEqual(newChatbotGraph().start_node_id,graph.start_node_id);
 const chosen=newChatbotGraph('101000102');assert.equal(chosen.nodes.find(node=>node.type==='start').data.phone_number_id,'101000102');assert.equal(Object.hasOwn(chosen,'pipeline_id'),false);
});

test('common output ports remain addressable without the old Continuar label while branching outputs retain their own labels',()=>{
 for(const type of ['start','text','delay','owner'])assert.deepEqual(chatbotPorts({type,data:{}}),[{id:'',label:''}]);
 assert.deepEqual(chatbotPorts({type:'options',data:{options:[{id:'sales',label:'Comercial'},{id:'team',label:'Atendimento'}]}}),[{id:'sales',label:'Comercial'},{id:'team',label:'Atendimento'}]);
 assert.deepEqual(chatbotPorts({type:'hours'}),[{id:'open',label:'Aberto'},{id:'closed',label:'Fechado'}]);
});

test('branch connections replace only their own output, preserve other branches, and reject cycles or missing destinations',()=>{
 const graph={version:1,start_node_id:'start',nodes:[{id:'start',type:'start',data:{}},{id:'options',type:'options',data:{options:[{id:'sales',label:'Comercial'},{id:'support',label:'Suporte'}]}},{id:'text',type:'text',data:{text:'Hello'}},{id:'human',type:'human',data:{}},{id:'end',type:'end',data:{}}],edges:[{source:'start',target:'options'},{source:'options',target:'human',sourceHandle:'support'}]};
 const connected=connectChatbotNodes(graph,'options','text','sales');assert.equal(graph.edges.length,2,'The original draft is not mutated');assert.ok(connected.edges.some(edge=>edge.sourceHandle==='support'&&edge.target==='human'));
 const replaced=connectChatbotNodes(connected,'options','end','sales');assert.equal(replaced.edges.length,3);assert.equal(replaced.edges.filter(edge=>edge.sourceHandle==='sales').length,1);assert.equal(replaced.edges.find(edge=>edge.sourceHandle==='sales').target,'end');
 const cycle=connectChatbotNodes(connected,'text','end');assert.throws(()=>connectChatbotNodes(cycle,'text','options'),/ciclo/);
 for(const [source,target,port] of [['options','start','sales'],['options','missing','sales'],['options','text','missing'],['end','human',''],['text','text','']])assert.throws(()=>connectChatbotNodes(graph,source,target,port),/válida/);
});

test('hours expose distinct open/closed destinations and deleting a node removes every reference while retaining the start',()=>{
 const graph={version:1,start_node_id:'start',nodes:[{id:'start',type:'start',data:{}},{id:'hours',type:'hours',data:{timezone:'America/Sao_Paulo',days:[1,2,3,4,5],start:'09:00',end:'18:00'}},{id:'agent',type:'agent',data:{}},{id:'human',type:'human',data:{}}],edges:[{source:'start',target:'hours'},{source:'hours',target:'agent',sourceHandle:'open'},{source:'hours',target:'human',sourceHandle:'closed'}]};
 assert.deepEqual(chatbotPorts(graph.nodes[1]),[{id:'open',label:'Aberto'},{id:'closed',label:'Fechado'}]);for(const type of ['agent','human','end'])assert.deepEqual(chatbotPorts({type}),[]);
 const removed=removeChatbotNode(graph,'hours');assert.deepEqual(removed.edges,[]);assert.equal(removed.nodes.length,3);assert.equal(graph.edges.length,3);assert.throws(()=>removeChatbotNode(graph,'start'),/início/);
});

test('node resizing preserves opposite anchors for all eight sides and corners, clamps dimensions and leaves original graph data untouched',()=>{
 const original={id:'size',type:'text',position:{x:500,y:600},size:{width:400,height:500},data:{text:'Conteúdo preservado'}};
 for(const direction of ['n','s','e','w','ne','nw','se','sw']){const resized=resizeChatbotNode(original,direction,40,30);assert.equal(resized.data.text,original.data.text);if(direction.includes('w'))assert.equal(resized.position.x+resized.size.width,900);else assert.equal(resized.position.x,500);if(direction.includes('n'))assert.equal(resized.position.y+resized.size.height,1100);else assert.equal(resized.position.y,600);assert.equal(resized.size.width,direction.includes('e')?440:direction.includes('w')?360:400);assert.equal(resized.size.height,direction.includes('s')?530:direction.includes('n')?470:500);}
 assert.deepEqual(original.size,{width:400,height:500});assert.deepEqual(original.position,{x:500,y:600});
 assert.deepEqual(resizeChatbotNode(original,'se',-10000,-10000).size,{width:240,height:160});assert.deepEqual(resizeChatbotNode(original,'se',10000,10000).size,{width:1000,height:1600});
 const legacy={id:'old',position:{x:10,y:10},data:{}};assert.deepEqual(chatbotNodeSize(legacy),{width:280,height:220});assert.equal(Object.hasOwn(legacy,'size'),false,'Reading defaults does not silently rewrite legacy geometry');
});

test('delay controls preserve seconds, minutes and hours exactly and reject unsupported subsecond or oversized values',()=>{
 for(const [value,unit,seconds] of [['90','seconds',90],['1.5','minutes',90],['2','hours',7200],['24','hours',86400]])assert.equal(chatbotDelaySeconds(value,unit),seconds);
 assert.deepEqual(chatbotDelayControl(7200),{unit:'hours',value:'2'});assert.deepEqual(chatbotDelayControl(120),{unit:'minutes',value:'2'});assert.deepEqual(chatbotDelayControl(31),{unit:'seconds',value:'31'});
 for(const [value,unit] of [['','seconds'],['0','seconds'],['1.5','seconds'],['25','hours'],['abc','minutes'],['1','invalid']])assert.throws(()=>chatbotDelaySeconds(value,unit),/1 segundo a 24 horas/);
});
