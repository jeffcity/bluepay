import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("项目清单含五端与产品导航", async () => {
  const catalog = JSON.parse(
    await readFile(
      new URL("../src/catalog/project.json", import.meta.url),
      "utf8"
    )
  );

  assert.equal(catalog.project.code, "BLUEPAY-DEMO");
  assert.deepEqual(catalog.modules, [
    ["ADMIN", "后台"],
    ["MERCHANT", "商户"],
    ["ADDRESS", "地址池"],
    ["BEAUTY_MERCHANT", "美人桥商户端"],
    ["BEAUTY_H5_MERCHANT", "美人桥H5商户端"]
  ]);
  assert.ok(catalog.nav.ADMIN.length);
  assert.ok(catalog.nav.MERCHANT.length);
  assert.ok(catalog.nav.ADDRESS.length);
  assert.ok(catalog.nav.BEAUTY_MERCHANT.length);
  assert.ok(catalog.nav.ADDRESS.some((g) => g.items.some((i) => i.id === "address-wallet")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-collect")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-merchant-transfer")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-daifu-flow")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-pay-order")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-black-list")));
  assert.ok(catalog.nav.ADMIN.some((g) => g.items.some((i) => i.id === "admin-telegram-config")));
  assert.ok(catalog.nav.MERCHANT.some((g) => g.items.some((i) => i.id === "merchant-order")));
  assert.ok(catalog.nav.BEAUTY_MERCHANT.some((g) => g.items.some((i) => i.id === "beauty-order-list")));
  assert.ok(catalog.nav.ADMIN.flatMap((g) => g.items || []).find((i) => i.id === "admin-pay-order").req.includes("BP-REQ-012"));
  assert.ok(catalog.nav.BEAUTY_MERCHANT.flatMap((g) => g.items || []).find((i) => i.id === "beauty-order-list").req.includes("BP-REQ-012"));
  assert.deepEqual(catalog.pages.find((page) => page.id === "BP-REQ-012").moduleCodes, ["ADMIN", "BEAUTY_MERCHANT", "BEAUTY_H5_MERCHANT"]);
  assert.equal(catalog.pages.find((page) => page.id === "BP-REQ-015").doc, "机器人设置-demo");
  assert.match(catalog.pages.find((page) => page.id === "BP-REQ-015").summary, /\/unblock/);
  assert.match(catalog.pages.find((page) => page.id === "BP-REQ-015").summary, /群 ID/);
  assert.equal(catalog.pages.find((page) => page.id === "BP-REQ-016").doc, "TG系统消息配置-demo");
  assert.match(catalog.pages.find((page) => page.id === "BP-REQ-016").summary, /进入黑名单/);
  assert.match(catalog.pages.find((page) => page.id === "BP-REQ-016").summary, /移出黑名单/);
  assert.ok(catalog.nav.ADMIN.flatMap((g) => g.items || []).find((i) => i.id === "admin-tg-system-message").req.includes("BP-REQ-016"));
  assert.ok(catalog.pages.every((page) => page.moduleCodes.includes("ADMIN") || page.moduleCodes.includes("MERCHANT") || page.moduleCodes.includes("ADDRESS") || page.moduleCodes.includes("BEAUTY_MERCHANT") || page.moduleCodes.includes("BEAUTY_H5_MERCHANT")));
});

test("母板为顶栏五端 + 产品左侧导航", async () => {
  const template = await readFile(
    new URL("../src/shell/index.template.html", import.meta.url),
    "utf8"
  );

  for (const expected of [
    "Bluepay",
    "mainNav",
    "sideNav",
    "__MODULES__",
    "__NAV__",
    "__DOCUMENTS__",
    "beauty-merchant-reference",
    "__BP_SURFACE__",
    "__BP_BOOT__"
  ]) {
    assert.match(
      template,
      new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    );
  }
  for (const removed of [
    "需求 Demo 中心",
    "项目说明",
    "跨后台",
    "HTML DEMO",
    "worktabs"
  ]) {
    assert.doesNotMatch(template, new RegExp(removed));
  }
});

test("H5 底栏保留原端所有业务页面和需求，账户复用钱包身份", async () => {
  const catalog = JSON.parse(await readFile("src/catalog/project.json", "utf8"));
  const items = code => catalog.nav[code].flatMap(group => group.items);
  const desktop = items("BEAUTY_MERCHANT");
  const mobile = items("BEAUTY_H5_MERCHANT");
  assert.deepEqual(mobile.map(item=>item.title), ["钱包","订单","记录","骗子库","我的"]);
  for (const source of desktop.filter(item=>item.doc)) {
    const target = mobile.find(item=>item.doc===source.doc && item.boot===source.boot);
    assert.ok(target, source.title);
    for (const req of source.req) {
      assert.ok(target.req.includes(req));
      assert.ok(catalog.pages.find(p=>p.id===req).moduleCodes.includes("BEAUTY_H5_MERCHANT"));
    }
  }
  const account = await readFile("src/h5/account.js", "utf8");
  for (const link of desktop.filter(item=>item.static)) assert.ok(account.includes(link.title));
  assert.equal(mobile.at(-1).doc, mobile[0].doc);
  for (const item of mobile) {
    assert.ok(item.id.startsWith("beauty-h5"));
    assert.ok(item.req.includes("BP-REQ-020"));
    assert.ok(["wallet","orders","risk"].includes(item.mobile));
  }
});
