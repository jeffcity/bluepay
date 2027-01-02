import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");

function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

async function readDocument(document) {
  const file = path.resolve(src, document.source);
  if (!file.startsWith(`${src}${path.sep}`)) {
    throw new Error(`页面源越界：${document.source}`);
  }
  const html = await readFile(file, "utf8");
  if (!html.includes("__USER_QR_LIB__")) return html;
  const qr = await readFile(path.join(root, "node_modules/qrcode-generator/qrcode.js"), "utf8");
  return html.replace("__USER_QR_LIB__", () => qr);
}

const catalog = JSON.parse(
  await readFile(path.join(src, "catalog/project.json"), "utf8")
);
const documents = Object.fromEntries(
  await Promise.all(
    catalog.documents.map(async (document) => [
      document.id,
      await readDocument(document)
    ])
  )
);
// Keep the self-contained offline entry. Only the H5 surface mounts these adapters.
const h5 = {
  testData: JSON.parse(await readFile(path.join(src, "h5/test-data.json"), "utf8")),
  walletData: {js: await readFile(path.join(src, "h5/wallet-data.js"), "utf8"), css: ""}
};
for (const name of ["common", "wallet", "wallet-views", "tickets", "orders", "risk"]) {
  const [css, js] = await Promise.all(["css", "js"].map(ext =>
    readFile(path.join(src, "h5", name + "." + ext), "utf8")
  ));
  h5[name] = { css, js };
}
// Inline Vue and Arco only in merchant H5 frames. No CDN or external runtime.
const bundle = await build({
  entryPoints: {
    snow: path.join(src, "h5/snow-layout.ts"),
    account: path.join(src, "h5/account.js")
  },
  write: false, bundle: true, minify: true, format: "iife", target: "es2020",
  outdir: path.join(root, "dist"), legalComments: "inline",
  define: {
    "process.env.NODE_ENV": '"production"',
    __VUE_OPTIONS_API__: "true",
    __VUE_PROD_DEVTOOLS__: "false",
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false"
  }
});
const bundled = name => bundle.outputFiles.find(file => path.basename(file.path) === name).text;
// Bundle the offline demonstration QR generator in the H5 account frame.
h5.account = {
  js: bundled("account.js"),
  css: await readFile(path.join(src, "h5/account.css"), "utf8")
};
const license = await readFile(path.join(src, "h5/LICENSE-SnowAdmin"), "utf8");
h5.snow = {
  js: "/*! SnowAdmin\n" + license + "*/\n" + bundled("snow.js"),
  css: await readFile(path.join(src, "h5/snow-layout.css"), "utf8")
};
h5.baseStyles = bundled("snow.css");
// Only the corresponding admin frames get these offline, redacted records.
const beautyAdmin = JSON.parse(await readFile(path.join(src, "admin/beauty-test-data.json"), "utf8"));
const shield = await readFile(path.join(src, "shell/shield.html"), "utf8");
const template = await readFile(
  path.join(src, "shell/index.template.html"),
  "utf8"
);
// Reuse the recharge ledger for the merchant administration and transfer views.
const smsModel = documents["M3短信充值-demo"].match(/<script id="sms-model">([\s\S]*?)<\/script>/)[1];
const output = template
  .replace("__SMS_MODEL__", () => smsModel)
  .replace("__BEAUTY_ADMIN_DATA__", () => safeJson(beautyAdmin))
  .replace("__SHIELD__", () => safeJson(shield))
  .replace("__H5__", () => safeJson(h5))
  .replace("__PROJECT__", () => safeJson(catalog.project))
  .replace("__MODULES__", () => safeJson(catalog.modules))
  .replace("__NAV__", () => safeJson(catalog.nav || {}))
  .replace("__PAGES__", () => safeJson(catalog.pages))
  .replace("__DOCUMENTS__", () => safeJson(documents));

if (/__(?:PROJECT|MODULES|NAV|PAGES|DOCUMENTS|H5|SHIELD|BEAUTY_ADMIN_DATA)__/.test(output)) {
  throw new Error("模板占位符未完全替换");
}
if (/\/Users\/|file:\/\//.test(output)) {
  throw new Error("构建产物包含本地绝对路径");
}

await mkdir(path.join(root, "dist"), { recursive: true });
await Promise.all([
  writeFile(path.join(root, "index.html"), output),
  writeFile(path.join(root, "dist/index.html"), output)
]);

console.log(
  `已构建 ${catalog.pages.length} 个页面、${catalog.documents.length} 个 Demo 文档。`
);
