import {readFileSync} from 'node:fs';
import {runInNewContext, Script} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const html=readFileSync('src/pages/用户管理/用户管理-demo.html','utf8');
const source=html.split('// USER_MODEL_START')[1].split('// USER_MODEL_END')[0];
const {createUser,matches,nextStep}=runInNewContext(source+'\n({createUser,matches,nextStep})');
test('用户管理脚本与后台导航可加载',()=>{
  for (const match of html.matchAll(/<script>([^]*?)<\/script>/g)) new Script(match[1]);
  const {nav}=JSON.parse(readFileSync('src/catalog/project.json','utf8'));
  const groups=Object.entries(nav).filter(([,groups])=>groups.flatMap(g=>g.items).some(x=>x.id==='admin-user'));
  assert.deepEqual(groups.map(([code])=>code),['ADMIN']);
  assert.match(html,/安全盾验证/);
});
test('同名部门按所属公司筛选，叠加登录保护和起止日期',()=>{
  const u=createUser(1,{name:'Demo',nick:'演示',dept:5,created:'2026-12-01 16:30:02'});
  const criteria={dept:1,name:'demo',phone:'',protection:'正常',from:'2026-12-01',to:'2026-12-01'};
  assert.equal(matches(u,criteria),true);
  for(const patch of [{dept:7},{enabled:'关闭'},{protection:'临时封锁'},{to:'2026-11-30'}]){
    assert.equal(matches(u,{...criteria,...patch}),false);
  }
});
test('全量切换不继承旧绑定，登录必须同时通过允许和临时码校验',()=>{
  const u=createUser(1,{bound:true,google:true});
  assert.equal(u.bound,false);
  assert.equal(nextStep(false,true,true),'bind');
  assert.equal(nextStep(true,false,true),'approve');
  assert.equal(nextStep(true,true,false),'code');
  assert.equal(nextStep(true,true,true),'done');
});
