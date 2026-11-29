import test from 'node:test';
import assert from 'node:assert/strict';
import {newChatbotGraph,chatbotPorts,connectChatbotNodes,removeChatbotNode} from '../public/assets/chatbots-workspace.js';

test('new chatbot is a graph with one start and explicit text/end edges, without activation or side effects',()=>{
 const graph=newChatbotGraph();assert.equal(graph.version,1);assert.equal(graph.nodes.length,3);assert.equal(graph.nodes.filter(node=>node.type==='start').length,1);assert.equal(graph.start_node_id,graph.nodes.find(node=>node.type==='start').id);
 assert.deepEqual(graph.edges,[{source:graph.nodes[0].id,target:graph.nodes[1].id},{source:graph.nodes[1].id,target:graph.nodes[2].id}]);assert.ok(graph.nodes.every(node=>Number.isFinite(node.position.x)&&Number.isFinite(node.position.y)));assert.ok(graph.nodes.every(node=>/^[a-zA-Z0-9_-]{1,40}$/.test(node.id)),'Client-created identifiers must satisfy the persisted graph contract');assert.notEqual(newChatbotGraph().start_node_id,graph.start_node_id);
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
