import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const html = await readFile("src/pages/钱包地址管理/钱包地址管理-demo.html", "utf8");
const script = html.split("<script>")[1].split("</script>")[0].split("    boot();")[0];

function setup() {
  const api = runInNewContext(script + `
    ({ merchantIds, changes, submitChange, resolveChange, rows })
  `, {});
  const row = api.rows.find(r => r.owner === "LAN_SHENG" && r.currency === "TRX");
  row.merchantIds = ["M00000901", "M00000902"];
  const next = { ...row, merchantIds: ["M00000902", "M00000903"], address: "Test-C" };
  return { ...api, row, next };
}

test("蓝盛商户号可留空，选择顺序不影响是否需要提交修改", () => {
  const { row, changes, merchantIds } = setup();
  assert.equal(merchantIds({merchantId: ""}).length, 0);
  assert.equal(merchantIds({merchantId: "M00000901"})[0], "M00000901");
  assert.equal(changes(row, {...row, merchantIds: [...row.merchantIds].reverse()}).length, 0);
  assert.equal(changes(row, {...row, merchantIds: []}).join(), "merchantIds");
});

test("待审核及驳回期间保留原地址和商户号，不能覆盖待审申请", () => {
  const { row, next, merchantIds, submitChange, resolveChange } = setup();
  const before = row.address;
  assert.ok(submitChange(row, next));
  assert.equal(submitChange(row, {...next, address: "Test-D"}), false);
  assert.equal(row.pending.address, next.address);
  assert.equal(row.address, before);
  assert.equal(merchantIds(row).join(), "M00000901,M00000902");
  resolveChange(row, false);
  assert.equal(row.pending, undefined);
  assert.equal(row.address, before);
  assert.equal(merchantIds(row).join(), "M00000901,M00000902");
});

test("审核通过后整笔生效，同一次申请只能处理一次", () => {
  const { row, next, merchantIds, submitChange, resolveChange } = setup();
  submitChange(row, next);
  assert.ok(resolveChange(row, true));
  assert.equal(row.address, "Test-C");
  assert.equal(merchantIds(row).join(), "M00000902,M00000903");
  assert.equal(row.pending, undefined);
  assert.equal(resolveChange(row, false), false);
  assert.equal(row.changeRejected, false);
});

test("地址维护页只提交和查看修改，不提供审核视角或审批按钮", () => {
  assert.doesNotMatch(html, /切换至审核视角|返回技术视角|id="(?:review-mode|approve|reject)"|派发预览/);
  assert.match(html, /提交审核/);
  assert.match(html, /查看修改/);
});
