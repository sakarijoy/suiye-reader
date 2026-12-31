# 随页阅读

[打开随页阅读](https://sakarijoy.github.io/suiye-reader/)

手机和电脑都能用的本地电子书阅读器。用 Safari 打开网页，先通过「共享」添加到主屏幕，再从新图标打开。首次加载需联网，看到「离线已就绪」后即可断网重开。

## 导入和阅读

- 点「导入并转书」选择一本或多本书。已有 EPUB 直接加入书架，其他支持的文件自动转换成 EPUB。可立即阅读，也可下载生成的文件。
- 支持无加密的 PDF、TXT、EPUB、MOBI、AZW、AZW3、DOCX、FB2、CBZ、HTML、HTM 和 Markdown 文件。单个文件上限 96 MB。
- PDF 优先提取文字。扫描页在本机识别简体中文，纯英文或乱码文件可用「转书选项」。识别结果可能有错字，图片、公式、表格或分栏可能缺失。长篇扫描件建议在电脑上处理。
- 需要保留 PDF 原页时，从设置里选「按原格式导入」。点书籍旁的「…」可改名或导出。
- 书籍、进度和书签保存在当前浏览器的本机数据库。程序不会上传书籍或同步数据。不同设备和入口的书架可能不同，请保留原文件。清除网站数据可能移除书架。

## 开发

使用 Node.js 24 和 npm。运行 `npm ci`、`npm run build`，从 docs 目录提供静态文件。部署时将 GitHub Pages 来源设为 main 分支的 /docs。更新离线包时同步更新 sw.js 和 build.mjs 中的缓存版本。安装 Playwright WebKit 和 Chromium 后运行 `npm test`，Windows 上 Chromium 测试使用 Edge。

PDF.js、Tesseract、fflate 和 Kindle 解析组件的许可文本随网页内嵌。

