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
  row.merchantId = "M00000901";
  const next = { ...row, merchantId: "M00000903", address: "Test-C" };
  return { ...api, row, next };
}

test("商户号允许留空或单选，不能提交多选、模糊搜索词或不存在的商户", () => {
  const { row, next, changes, submitChange, resolveChange } = setup();
  assert.equal(changes(row, {...row}).length, 0);
  for (const merchantId of ["901", "M99999999", "M00000901、M00000902", ["M00000901", "M00000902"]]) {
    assert.equal(submitChange(row, {...next, merchantId}), false);
  }
  assert.equal(submitChange(row, {...next, merchantIds: ["M00000901", "M00000902"]}), false);
  assert.ok(submitChange(row, {...row, merchantId: ""}));
  assert.ok(resolveChange(row, true));
  assert.equal(row.merchantId, "");
});

test("历史多商户归属在改绑生效前完整保留，旧多选申请不能生效", () => {
  const { row, next, merchantIds, submitChange, resolveChange } = setup();
  row.merchantIds = ["M00000901", "M00000902"];
  row.pending = {...next, merchantIds: row.merchantIds};
  assert.equal(resolveChange(row, true), false);
  assert.ok(resolveChange(row, false));
  assert.ok(submitChange(row, next));
  assert.equal(merchantIds(row).join(), "M00000901,M00000902");
  assert.ok(resolveChange(row, true));
  assert.equal(row.merchantId, "M00000903");
  assert.equal(row.merchantIds, undefined);
});

test("待审核及驳回期间保留原地址和商户号，不能覆盖待审申请", () => {
  const { row, next, merchantIds, submitChange, resolveChange } = setup();
  const before = row.address;
  assert.ok(submitChange(row, next));
  assert.equal(submitChange(row, {...next, address: "Test-D"}), false);
  assert.equal(row.pending.address, next.address);
  assert.equal(row.address, before);
  assert.equal(merchantIds(row).join(), "M00000901");
  resolveChange(row, false);
  assert.equal(row.pending, undefined);
  assert.equal(row.address, before);
  assert.equal(merchantIds(row).join(), "M00000901");
});

test("审核通过后整笔生效，同一次申请只能处理一次", () => {
  const { row, next, merchantIds, submitChange, resolveChange } = setup();
  submitChange(row, next);
  assert.ok(resolveChange(row, true));
  assert.equal(row.address, "Test-C");
  assert.equal(merchantIds(row).join(), "M00000903");
  assert.equal(row.pending, undefined);
  assert.equal(resolveChange(row, false), false);
  assert.equal(row.changeRejected, false);
});

test("地址维护页只提交和查看修改，不提供审核视角或审批按钮", () => {
  assert.doesNotMatch(html, /切换至审核视角|返回技术视角|id="(?:review-mode|approve|reject)"|派发预览/);
  assert.match(html, /提交审核/);
  assert.match(html, /查看修改/);
});
