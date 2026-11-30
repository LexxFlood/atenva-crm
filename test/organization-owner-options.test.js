import test from 'node:test';
import assert from 'node:assert/strict';
import {activeOrganizationOwners,organizationOwnerOptions} from '../public/assets/organization-owner-options.js';
const users=[{id:1,name:'Admin com vínculo',role:'admin',company_role:'owner',is_master:1,is_active:1},{id:2,name:'Gestora',role:'manager',is_active:1},{id:3,name:'Atendente',role:'agent',is_active:1},{id:4,name:'Plataforma sem vínculo local',role:'master',is_master:1,is_active:1},{id:5,name:'Inativo',role:'agent',is_active:0},{id:6,name:'Vínculo inativo',role:'admin',membership_active:false},{id:7,name:'Usuário desativado',role:'admin',is_active:'0'}];
test('organization owner choices retain every active local role including an explicitly linked platform administrator',()=>{
 const owners=activeOrganizationOwners(users);assert.deepEqual(owners.map(user=>[user.id,user.role]),[[1,'admin'],[2,'manager'],[3,'agent']]);assert.equal(owners[0].is_master,1);assert.equal(users[0].company_role,'owner');
});
test('owner markup keeps an unavailable saved owner as disabled history and leaves null explicitly selectable',()=>{
 const historical=organizationOwnerOptions(users,90,{currentName:'Pessoa <anterior>'});assert.match(historical,/<option value="90" selected disabled>Pessoa &lt;anterior&gt; \(indisponível\)<\/option>/);assert.match(historical,/<option value="" >Sem responsável<\/option>/);assert.match(historical,/>Admin com vínculo<\/option>/);assert.doesNotMatch(historical,/Plataforma sem vínculo local|Inativo|Vínculo inativo/);const clear=organizationOwnerOptions(users,null);assert.match(clear,/<option value="" selected>Sem responsável<\/option>/);assert.doesNotMatch(clear,/<option value="[1-9]\d*" selected/);
});
test('the local company role controls assignability and duplicate rows never duplicate a person',()=>{
 const owners=activeOrganizationOwners([{id:8,name:'Membro global',role:'master',company_role:'manager',isMaster:true},{id:8,name:'Membro global atualizado',role:'master',company_role:'manager',isMaster:true}]);assert.equal(owners.length,1);assert.equal(owners[0].role,'manager');assert.match(organizationOwnerOptions(owners,8,{includeRole:true}),/>Membro global atualizado · Gestor<\/option>/);
});
