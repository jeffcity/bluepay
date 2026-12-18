# Bluepay 统一 Demo

蓝盛代付产品 HTML Demo 的统一维护仓库。所有需求都在同一个产品 Demo 中持续更新既有业务页面。

本仓库只维护统一入口、产品导航及其正式业务页面源，不收纳需求专属 Demo、PRD、截图、Graphify 产物或历史归档。

## 本地使用

```bash
npm ci
npm run build
npm run check
```

构建后打开根目录 `index.html`，即可查看统一 Demo 入口。

## 美人桥 H5 评审

构建后运行 `python3 -m http.server 8788 --bind 127.0.0.1 --directory dist`，打开[钱包首页](http://127.0.0.1:8788/index.html#beauty-h5)。桌面端可以切换预览宽度，触屏设备按实际宽度展示。

移动端复用原有页面，使用 Vue 3、VueUse 和 Arco Design Vue，沿用 [SnowAdmin](https://github.com/imwangfan/SnowAdmin) 的设备断点和抽屉布局。构建时将依赖打包进统一入口。

公开版使用脱敏测试快照。商户、归属、订单编号均已替换，保留金额、状态和跨页关联。账户验证、钱包操作、订单处理和骗子库审核仅用于浏览器内演示。请勿输入真实凭据或发起实际转账。

## 评审与交付

- 唯一评审入口：仓库根目录 `index.html`。
- `src/pages/` 只用于内部编辑，不作为交付给用户的查看链接。
- 每次改动完成后运行构建与检查，从统一入口确认页面可达。
- 对用户只提供统一入口，并按产品菜单名称列出本次修改页面；不得提供独立需求 Demo 或源码页面作为替代入口。

## 目录

- `src/pages/`：按业务页面维护的正式 Demo 源文件；后续需求优先更新既有页面，不按需求复制同一页面
- `src/catalog/project.json`：页面、后台归属和源文件清单
- `src/h5/` 和 `src/admin/` 分别提供移动端适配和后台测试数据
- `src/shell/index.template.html`：统一 Demo 入口母板
- `scripts/`：构建与完整性检查
- `test/`：项目结构和构建测试
- `docs/业务页面迭代.md`：既有页面更新与真实新增页面的接入规则

## 展示分类

- 后台
- 商户
- 地址池
- 美人桥商户端
- [美人桥H5商户端](index.html#beauty-h5)

新需求仍在上级产品资料库中按完整需求包维护；页面变更直接合入本仓库中对应的既有业务页面，不复制需求专属 Demo。

## 新需求接入与页面迭代

1. 先从 `src/catalog/project.json` 定位受影响业务页的 `doc` 和 `boot`，并更新该业务页的既有源文件。
2. 新增字段、状态、币种或交互时，保留该页面原有能力；同一页面不得复制出第二份 Demo。
3. 只有新增真实产品页面或独立端时，才在 `src/pages/` 新增源文件，并在 `src/catalog/project.json` 登记。
4. 同时影响多个端时只保留一份 Demo，并在 `moduleCodes` 登记多个端。
5. `src/pages/` 下所有正式页面源都必须登记；未登记文件视为遗留副本，不得继续维护。
6. 运行 `npm run check`，确认统一入口和既有页面正常后再提交和推送。

不要直接修改 `index.html` 或 `dist/`，它们是构建产物。

## 2026-10-14：iframe 标注兼容与制作规范

切端或切页装载完整 HTML 时使用新 iframe 窗口与同步文档写入，避免此前跨端切换触发的标注失效；保持原有导航、业务源、状态与交付结构。React 壳使用稳定宿主并隔离过期加载回调，路由/context 在内页脚本运行前初始化。

实现与验收规则见 [Demo iframe 装载与标注生命周期](docs/demo-iframe-annotation-lifecycle.md)。SaaS 标注恢复已由用户确认；其他三个项目的程序和切换检查与人工标注确认分别记录，构建成功不能代替标注验收。
