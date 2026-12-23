import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const read = path => readFileSync(path,'utf8');
const shell = read('src/shell/index.template.html');
const shared = read('src/shell/shield.html');
const merchant = read('src/pages/机器人分层播报与多人确认/机器人分层播报与多人确认-demo.html');

test('安全盾标记定位到实际后台菜单，不误标复用相同文档的无关页面',()=>{
  const paths=runInNewContext('('+shell.split('const shieldPaths=')[1].split(';')[0]+')');
  const menus=JSON.parse(read('src/catalog/project.json')).nav.ADMIN.flatMap(g=>g.items);
  for(const id of Object.keys(paths))assert.ok(menus.some(item=>item.id===id&&!item.hidden),id);
  for(const id of ['admin-merchant','admin-withdraw','admin-merchant-transfer','admin-payout',
    'admin-collect','admin-beauty-wallet','admin-beauty-wallet-management','admin-user',
    'admin-black-list','admin-crypto-order','admin-crypto-payout','admin-payout-channel',
    'admin-pay-order','admin-payout-orders'])assert.ok(paths[id],id);
  for(const id of ['admin-daifu-flow','admin-mc-flow','admin-telegram-config'])assert.equal(paths[id],undefined);
});

test('商户操作列的六个验证入口与商户身份联动',()=>{
  const source=merchant.slice(merchant.indexOf('    const parentByMerchant='),merchant.indexOf('    function escapeTierText'));
  const blank=()=>'';
  const scope={merchants:Array.from({length:6},(_,i)=>['商户'+i,'M'+i,0,0]),
    button:blank,field:blank,input:blank,select:blank,switchControl:blank,pagination:blank,mockLink:blank};
  const actions=runInNewContext(source+';merchantPage()',scope);
  const labels=[...actions.matchAll(/data-shield-action="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual([...new Set(labels)].sort(),['编辑密码','查看密钥','重置安全盾绑定','绑定到主账户','解绑主账户','删除'].sort());
  assert.equal(labels.filter(x=>x==='绑定到主账户').length,4);
  assert.equal(labels.filter(x=>x==='解绑主账户').length,1);
  assert.doesNotMatch(actions,/谷歌|Google/);
});

test('关键操作只允许正确演示临时码，失败时保留表单',()=>{
  const scope={window:{}};
  runInNewContext(shared.split('<script>')[1].split('</script>')[0],scope);
  const input={focus(){},select(){}},error={};
  const root={querySelector:()=>({querySelector:s=>s==='input'?input:error})};
  for(const value of ['', '12345','000000','1234567','123456']){
    input.value=value;
    assert.equal(scope.window.shieldDemo.check(root),value==='123456');
    assert.equal(Boolean(error.textContent),value!=='123456');
  }
});
