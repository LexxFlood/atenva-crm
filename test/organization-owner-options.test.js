import test from 'node:test';
import assert from 'node:assert/strict';
import {activeOrganizationOwners,organizationOwnerOptions} from '../public/assets/organization-owner-options.js';

const users=[
 {id:1,name:'Administrador da organização',role:'admin',company_role:'owner',is_active:1},
 {id:2,name:'Gestora',role:'manager',is_active:1},
 {id:3,name:'Atendente',role:'agent',is_active:1},
 {id:4,name:'Equipe da plataforma',role:'admin',company_role:'owner',is_master:1,is_active:1},
 {id:5,name:'Inativo',role:'agent',is_active:0},
 {id:6,name:'Vínculo inativo',role:'admin',membership_active:false},
 {id:7,name:'Usuário desativado',role:'admin',is_active:'0'}
];

test('organization choices include every active local role and exclude platform staff despite an explicit local membership',()=>{
 const owners=activeOrganizationOwners(users);assert.deepEqual(owners.map(user=>[user.id,user.role]),[[1,'admin'],[2,'manager'],[3,'agent']]);assert.equal(users[0].company_role,'owner');assert.equal(users[3].is_master,1);
 for(const flag of [{is_master:1},{isMaster:true},{is_platform_staff:'1'},{isPlatformStaff:true},{isPlatformAdmin:true},{platform_role:'onboarding_manager'},{role:'master'}])assert.deepEqual(activeOrganizationOwners([{id:8,name:'Equipe Atenva',company_role:'admin',is_active:1,...flag}]),[]);
});

test('only both trusted backend exception markers retain an operational staff membership',()=>{
 const staff={id:9,name:'Responsável autorizado',company_id:8,role:'master',company_role:'owner',isMaster:true,is_active:1};
 assert.deepEqual(activeOrganizationOwners([staff,{...staff,operational_assignment_exception:1},{...staff,owner_assignment_allowed:1}]),[]);
 const approved={...staff,owner_assignment_allowed:1,operational_assignment_exception:1},owners=activeOrganizationOwners([approved]);assert.equal(owners.length,1);assert.equal(owners[0].role,'admin');assert.equal(owners[0].company_id,8);assert.ok(organizationOwnerOptions(owners,9,{includeRole:true}).includes('Responsável autorizado · Administrador'));
 for(const flags of [{is_active:0},{membership_active:0},{membership_is_active:'false'},{owner_assignment_allowed:false},{status:'disabled'}])assert.deepEqual(activeOrganizationOwners([{...approved,...flags}]),[]);
});

test('owner markup retains an excluded saved owner as disabled history and permits clearing it',()=>{
 const historical=organizationOwnerOptions(users,4,{currentName:'Pessoa <anterior>'});assert.ok(historical.includes('<option value="4" selected disabled>Pessoa &lt;anterior&gt; (indisponível)</option>'));assert.ok(historical.includes('<option value="" >Sem responsável</option>'));assert.ok(historical.includes('Administrador da organização'));assert.doesNotMatch(historical,/Equipe da plataforma|Inativo|Vínculo inativo/);
 const clear=organizationOwnerOptions(users,null);assert.ok(clear.includes('<option value="" selected>Sem responsável</option>'));assert.doesNotMatch(clear,/<option value="[1-9]\d*" selected/);
});

test('local membership roles normalize consistently and duplicate records do not duplicate choices',()=>{
 const owners=activeOrganizationOwners([{id:10,name:'Gestora',role:'agent',company_role:' MANAGER ',is_active:'true'},{id:10,name:'Gestora atualizada',role:'agent',company_role:'manager',is_active:1},{id:11,name:'Proprietário',role:' OWNER ',is_active:true},{id:12,name:'Não operacional',role:'master',company_role:'auditor',is_active:1}]);assert.deepEqual(owners.map(user=>[user.id,user.role]),[[10,'manager'],[11,'admin']]);assert.ok(organizationOwnerOptions(owners,10,{includeRole:true}).includes('Gestora atualizada · Gestor'));
 assert.deepEqual(activeOrganizationOwners([{id:13,name:'Negado pelo catálogo',role:'admin',is_active:1,owner_assignment_allowed:'false'}]),[]);
 assert.deepEqual(activeOrganizationOwners(null),[]);
});
