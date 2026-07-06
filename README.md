# Konachan Viewer

一个面向桌面端和移动端的 Konachan 壁纸浏览 PWA。前端使用 React、TypeScript 和 Vite，后端使用 Express 抓取并解析 Konachan 页面，同时代理图片请求。

## 功能

- 瀑布流浏览和标签搜索（支持包含/排除标签，空格自动转为下划线）
- 图片预览、双指缩放和滑动手势操作（上一张/下一张）
- 收藏管理（独立 IndexedDB 存储，不受缓存驱逐影响）
- 本地下载队列（后台轮询下载，持久化到 IndexedDB）
- IndexedDB 本地数据存储（图片缓存、收藏、下载、设置）
- PWA 安装、静态资源预缓存和自动更新
- Express API 代理及单页应用路由回退

## 技术栈

| 类别 | 技术 |
| --- | --- |
| 前端框架 | React 18 + TypeScript |
| 构建工具 | Vite 5 |
| 路由 | react-router-dom v6 |
| 样式 | Tailwind CSS 3 + PostCSS + Autoprefixer |
| 后端 | Express 4 + tsx |
| HTML 解析 | Cheerio |
| 本地数据库 | IndexedDB（`idb` 封装） |
| PWA | vite-plugin-pwa + Workbox |
| 路径别名 | `@/` → `src/` |

## 运行要求

- Node.js `20.18.1` 或更高版本
- npm
- 能够访问 `https://konachan.net` 的网络环境

Node.js 的最低版本来自当前 `cheerio@1.2.0` 依赖。推荐使用 Node.js 20 LTS 或更新的 LTS 版本。

## 安装

```bash
npm ci
```

Windows PowerShell 如果因执行策略无法运行 `npm.ps1`，可改用：

```powershell
npm.cmd ci
```

## 本地开发

同时启动 Vite 开发服务器和 Express API：

```bash
npm run dev
```

默认地址：

- 前端：`http://localhost:5173`
- API：`http://localhost:3001`

开发环境中，Vite 会将 `/api` 请求代理到 `http://localhost:3001`。

也可以分别启动：

```bash
npm run dev:vite
npm run dev:server
```

## 生产构建

```bash
npm ci
npm run build
```

构建产物位于 `dist/`，包括压缩后的 JavaScript、CSS、Web App Manifest 和 Service Worker。

在本地检查前端构建产物可运行：

```bash
npm run preview
```

`preview` 只用于检查 Vite 静态产物，不会启动 Express API。需要测试完整应用时，应在构建后运行：

```bash
npm start
```

然后访问 `http://localhost:3001`。

## 部署

生产环境需要同时保留以下内容：

```text
dist/
server/
package.json
package-lock.json
node_modules/
```

Express 会完成三项工作：

1. 提供 `dist/` 中的静态资源。
2. 提供 `/api/overview`、`/api/preview/:imageId` 和 `/api/proxy-image`。
3. 将其他路径回退到 `dist/index.html`，支持 React Router 刷新和直接访问子路由。

### 直接运行

```bash
npm ci
npm run build
PORT=3001 npm start
```

Windows PowerShell：

```powershell
npm.cmd ci
npm.cmd run build
$env:PORT = "3001"
npm.cmd start
```

注意：当前 `npm start` 使用 `tsx` 直接运行 TypeScript 服务端，而 `tsx` 位于 `devDependencies`，因此部署时不要使用 `npm ci --omit=dev`。

### 使用 systemd

以下示例假设项目部署到 `/opt/konachan-viewer`，Node.js 和 npm 已安装：

```ini
[Unit]
Description=Konachan Viewer
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/konachan-viewer
Environment=NODE_ENV=production
Environment=PORT=3001
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target
```

将文件保存为 `/etc/systemd/system/konachan-viewer.service` 后执行：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now konachan-viewer
sudo systemctl status konachan-viewer
```

### 使用 Nginx 和 HTTPS

推荐让 Express 只监听内部端口，再由 Nginx 提供域名和 HTTPS：

```nginx
server {
    listen 80;
    server_name example.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

配置完成后检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

除 `localhost` 外，浏览器通常要求通过 HTTPS 才能启用 Service Worker 和完整 PWA 功能。生产域名应配置 TLS 证书，例如使用 Certbot。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | Express 服务监听端口 |

项目当前没有其他必需的环境变量。上游地址在代码中固定为 `https://konachan.net`。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 同时启动前端和 API 开发服务 |
| `npm run dev:vite` | 仅启动 Vite |
| `npm run dev:server` | 仅启动 Express API |
| `npm run build` | 构建生产前端和 PWA 资源 |
| `npm run preview` | 预览静态构建产物，不含 API |
| `npm start` | 启动完整生产服务 |

---

## 项目结构

```text
public/
  icons/favicon.svg       PWA 图标
  manifest.json           Web App Manifest（fallback，构建时由 vite-plugin-pwa 覆盖）
server/
  index.ts                Express 服务：API 路由、请求日志、静态文件、SPA 回退
  parser.ts               Konachan HTML 解析（Cheerio，含 TODO 选择器）
src/
  api/
    client.ts             前端 API 客户端（fetchOverview / fetchPreview / fetchImageBlob）
  components/
    layout/
      Layout.tsx           根布局：NavBar + Outlet + ToastContainer
      NavBar.tsx           顶栏：HamburgerMenu + SearchBar + 设置按钮
      HamburgerMenu.tsx    汉堡菜单：Home / Favorites / Downloads 导航
    overview/
      OverviewPage.tsx     瀑布流主页：标签搜索、分页加载、滚动位置恢复；useRenderWindow sensor/actuator模式管理缓存窗口
      GridLayout.tsx       等宽缩略图网格（grid-cols-{2,3,4}）+ IntersectionObserver 无限滚动
      GridThumbCard.tsx    等宽缩略图卡片（aspect-[4/3]，object-contain）
      MasonryGrid.tsx      瀑布流缩略图网格（CSS columns）+ 无限滚动（备用/实验布局）
      MasonryThumbCard.tsx 瀑布流缩略图卡片（break-inside-avoid）
      SearchBar.tsx        标签搜索栏：标签气泡、排除标签（前缀 -）、Enter/Blur 提交
    preview/
      PreviewPage.tsx      图片预览页：序列加载、邻居预加载、渲染回收、分页自动扩展、左右切换按钮
      ImageViewer.tsx      图片查看器：手势（缩放/拖拽）、Auto Rotate、ResizeObserver
      InfoSheet.tsx        底部信息面板：收藏/下载按钮、图片元数据、标签列表
      PreviewNavButtons.tsx 左右方向箭头按钮（仅从概览进入时显示），样式与InfoSheet同风格
    favorites/
      FavoritesPage.tsx    收藏页：从 IndexedDB 加载、响应收藏版本变更
    downloads/
      DownloadsPage.tsx    下载管理页：列表展示、状态色标、失败弹窗
    settings/
      SettingsPage.tsx     设置页：Auto Rotate / 概览缓存页数 / 预览缓存数量 / 版本号
    ui/
      Toast.tsx            Toast 通知容器（info/success/error，2.5s 自动消失）
      Modal.tsx            通用弹窗
      LoadingSpinner.tsx   加载动画
  hooks/
    useImageGesture.ts     图片手势 Hook：单指拖拽、双指缩放、滚轮缩放、双击缩放、滑动检测
    useRenderWindow.ts     渲染窗口传感器 Hook：sentinel + visibility 监控 → 输出 desiredRange 指导父组件扩展/回收
    usePageVisibility.ts   视口可见性追踪 Hook：IntersectionObserver + MutationObserver 监控可见页码
    useImageIdTooltip.ts   图片ID提示 Hook：pointer悬停/长按浮窗
    useImageZoom.ts        图片缩放 Hook：pinch-zoom、pan、double-tap
  store/
    AppContext.tsx          React Context 全局状态：概览状态恢复、收藏ID集合、Toast 系统
  db/
    index.ts               IndexedDB 连接、Schema 定义（5个 object store）
    images.ts              图片缓存 CRUD、排序查询、缓存驱逐
    favorites.ts           收藏 CRUD（独立 store，不受缓存驱逐）
    downloads.ts           下载队列 CRUD、Blob 二进制存储、状态管理
    settings.ts            键值设置存取
  utils/
    tags.ts                标签解析（空格→下划线、排除标签 - 前缀）
    constants.ts           常量：缓存默认值、缩放范围、滑动阈值、断点列数
    downloadManager.ts     下载 Worker：2s 轮询、状态恢复、逐一下载
  App.tsx                  路由定义（BrowserRouter + Routes）
  main.tsx                 入口：挂载 React、启动下载 Worker
  index.css                Tailwind 指令 + 全局样式（暗色背景、滚动条、Toast 动画）
vite.config.ts             Vite 配置：React 插件、PWA 插件、API 代理、构建输出
tailwind.config.js         Tailwind 内容路径
postcss.config.js          PostCSS 插件（Tailwind + Autoprefixer）
tsconfig.json              前端 TS 配置（ES2020、JSX、@/* 路径别名）
tsconfig.node.json         服务端/构建 TS 配置
index.html                 入口 HTML
```

---

## 前端路由

| 路由 | 页面组件 | 说明 |
| --- | --- | --- |
| `/` | `OverviewPage` | 主页，支持 `?tags=` 查询参数进行标签搜索 |
| `/preview/:imageId?source=overview&tags=` | `PreviewPage` | 从概览进入，支持左右箭头按概览顺序切换图片 |
| `/preview/:imageId?source=favorites` | `PreviewPage` | 从收藏进入，从 favorites store 加载（不查 images 缓存或 API） |
| `/preview/:imageId?source=local` | `PreviewPage` | 从本地下载查看，从 downloads store 加载（含 blob Object URL，支持离线） |
| `/favorites` | `FavoritesPage` | 收藏列表 |
| `/downloads` | `DownloadsPage` | 下载队列和已下载管理 |
| `/settings` | `SettingsPage` | 用户设置 |

---

## API 接口

所有 API 均以 `/api` 为前缀，开发时由 Vite 代理到 `http://localhost:3001`。

### `GET /api/overview`

获取 Konachan 帖子列表页。

**查询参数**：

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `page` | number | `1` | 页码（≥1） |
| `tags` | string | `""` | 搜索标签（空格分隔，`+` 连接） |

**响应** (`200`)：

```json
{
  "images": [
    {
      "imageId": 123456,
      "thumbnailImgUrl": "https://konachan.net/...",
      "tags": "tag1 tag2 ..."
    }
  ],
  "pagination": {
    "currentPage": 1,
    "hasNext": true
  }
}
```

**错误响应** (`400`)：`{ "error": "page must be a positive integer" }`

### `GET /api/preview/:imageId`

获取单张图片的详细信息。

**路径参数**：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `imageId` | number | 图片 ID（≥1） |

**响应** (`200`)：

```json
{
  "imageId": 123456,
  "previewImgUrl": "https://...",
  "originalImgUrl": "https://...",
  "tags": ["tag1", "tag2"],
  "dimensions": "1920x1080",
  "source": "https://source.example.com",
  "rating": "safe",
  "fileSize": "2.5 MB"
}
```

### `GET /api/proxy-image`

代理下载 Konachan 图片（绕过跨域限制）。

**查询参数**：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `url` | string | 完整图片 URL（仅允许 `konachan.net` 域名） |

**安全限制**：

- 目标域名必须是 `konachan.net`，否则返回 `403`
- 响应体限制最大 50MB，超过返回 `413`
- 响应缓存 `Cache-Control: public, max-age=86400`
- 超时 30s

---

## IndexedDB 数据模型

数据库名称：`konachan-viewer`，当前版本：`1`。

### Object Store：`images`（图片缓存）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `imageId` | number (PK) | 图片 ID |
| `thumbnailImgUrl` | string | 缩略图 URL |
| `previewImgUrl` | string | 预览图 URL |
| `originalImgUrl` | string | 原图下载 URL |
| `tags` | string[] | 标签数组 |
| `dimensions` | string | 尺寸（如 `1920x1080`） |
| `source` | string | 来源 URL |
| `rating` | string | 分级 |
| `fileSize` | string | 文件大小 |
| `page` | number | 所属概览页码 |
| `tagsQuery` | string | 搜索标签查询串 |
| `cachedAt` | number | 缓存时间戳 |
| `sortKey` | string | 复合排序键：`tagsQuery\|paddedCachedAt` |

索引：`by_cached_at(cachedAt)`、`by_sort_key(sortKey)`、`by_tags_page([tagsQuery, page])`

> **缓存驱逐**：图片缓存在 `images` store 中会被自动驱逐——概览页超过前后 N 页窗口、预览页超过前后 N+1 张滑动窗口的缓存会被清理。收藏和下载数据保存在独立 store 中，不受驱逐影响。

### Object Store：`favorites`（收藏）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `imageId` | number (PK) | 图片 ID |
| `thumbnailImgUrl` | string | 缩略图 URL |
| `previewImgUrl` | string | 预览图 URL |
| `originalImgUrl` | string | 原图 URL |
| `tags` | string[] | 标签数组 |
| `dimensions` | string | 尺寸 |
| `source` | string | 来源 |
| `rating` | string | 分级 |
| `fileSize` | string | 文件大小 |
| `addedAt` | number | 添加时间戳 |

索引：`by_added_at(addedAt)`

### Object Store：`downloads`（下载队列）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number (auto PK) | 自增主键 |
| `imageId` | number | 图片 ID |
| `url` | string | 下载 URL |
| `title` | string | 显示标题 |
| `status` | string | `pending` / `downloading` / `completed` / `failed` |
| `error` | string? | 失败原因 |
| `timestamp` | number | 创建时间戳 |
| `blob` | Blob? | 二进制图片数据（仅 completed 状态） |
| `thumbnailImgUrl` | string? | 缩略图 URL（离线查看元数据） |
| `previewImgUrl` | string? | 预览图 URL |
| `tags` | string[]? | 标签 |
| `dimensions` | string? | 尺寸 |
| `source` | string? | 来源 |
| `rating` | string? | 分级 |
| `fileSize` | string? | 文件大小 |

索引：`by_status(status)`、`by_timestamp(timestamp)`、`by_image_id(imageId)`

### Object Store：`settings`（设置）

键值对存储，`key` 为字符串主键：

| 键 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `autoRotate` | boolean | `false` | 是否自动旋转图片适配屏幕 |
| `overviewCacheSize` | number | `1` | 概览页前后保留页数（1-5） |
| `previewCacheSize` | number | `3` | 预览前后保留图片数（1-10） |

---

## 状态管理

全局状态通过 React Context（`AppContext`）管理，使用 `useReducer` 模式。Context 挂载在 `<AppProvider>` 中，包裹所有路由。

### State 结构

```typescript
interface AppState {
  overviewState: OverviewState | null;  // 概览页保存状态（用于返回恢复）
  favoriteIds: Set<number>;             // 收藏 ID 集合（快速查重）
  favoritesVersion: number;             // 收藏版本号（触发列表刷新）
  downloadsVersion: number;             // 下载版本号（触发列表刷新）
}
```

### Actions

| Action | 说明 |
| --- | --- |
| `SAVE_OVERVIEW_STATE` | 保存概览页状态（页码、滚动位置、标签、图片ID列表） |
| `CLEAR_OVERVIEW_STATE` | 清除概览页状态 |
| `SET_FAVORITE_IDS` | 初始化加载收藏 ID 集合 |
| `ADD_FAVORITE` | 内存中添加收藏 ID |
| `REMOVE_FAVORITE` | 内存中移除收藏 ID |
| `BUMP_FAVORITES` | 递增收藏版本号（触发 FavoritesPage 重新加载） |
| `BUMP_DOWNLOADS` | 递增下载版本号（触发 DownloadsPage 重新加载） |

### Toast 通知系统

```typescript
showToast(message: string, type?: 'info' | 'error' | 'success')
```

Toast 在屏幕底部居中显示，2.5 秒后自动消失。info 为灰色，error 为红色，success 为绿色。

---

## 核心数据流

### 1. 概览页（瀑布流）

```
用户输入标签 → SearchBar 解析 → 更新 URL (?tags=...) → OverviewPage 检测参数变化
  → fetchOverview(page, tags) → /api/overview → Cheerio 解析 konachan.net
  → 返回图片列表 → saveImage() 写入 IndexedDB images store
  → 渲染缩略图 → 点击 → navigate(/preview/:id)
  → useRenderWindow 传感器监控 sentinel 交叉 + usePageVisibility 可见页码变化
    → 输出 desiredRange { startPage, endPage }
  → OverviewPage maintainWindow 按 desiredRange 加载缺失页 + 清出超出范围的页
  → scrollAnchorRef + useLayoutEffect 补偿滚动位置防止画面跳动
```

### 2. 预览页

```
PreviewPage mount → 从 URL 获取 imageId、source、tags
  → source=overview？→ 从 IndexedDB getImageSequenceInRange() 构建有序 imageId 序列
    → pageStarts/pageEnds Map 记录每页在序列中的起止位置
    → 预加载前后邻居（previewCacheSize 范围）到内存 Map<imageId, PreviewResponse>
    → 渲染 PreviewNavButtons（左右箭头）+ ImageViewer + InfoSheet
    → 左右切换 → evictAndPreload(newIndex, N)：保留 ±(N+1)，回收其余，预加载新窗口
    → 预加载窗口边缘触及分页边界？
      → 左边缘接触 minCachedPage 首张图 → expandBackward(minPage-1) → fetchOverview + saveOverviewBatch → rebuildSequenceFromRange
      → 右边缘接触 maxCachedPage 末张图 → expandForward(maxPage+1) → fetchOverview + saveOverviewBatch → rebuildSequenceFromRange
  → source=favorites？→ 从 favorites store 通过 getFavorite(imageId) 直接读取（不查 images 缓存或 API）
    → 记录不存在 → 显示错误提示（数据异常，不降级）
  → source=local？→ 从 downloads store 通过 loadDownloadPreview(imageId) 读取
    → 已完成的下载如有 blob → 创建 blob Object URL 直接渲染（支持离线查看）
    → 记录不存在 → 显示错误提示（数据异常，不降级）
```

### 3. 收藏流程

```
用户点击 Favorite → addFavorite() 写入 favorites store（独立于 images cache）
  → dispatch ADD_FAVORITE 更新内存 Set
  → dispatch BUMP_FAVORITES 触发收藏列表刷新
  → FavoritesPage 从 favorites store 读取（不依赖 images cache）
  → 点击收藏项 → navigate(/preview/:id?source=favorites) → PreviewPage 从 favorites store 加载完整数据
```

### 4. 下载流程

```
用户点击 Download → addDownload() 写入 downloads store（status: pending）
  → dispatch BUMP_DOWNLOADS
  → downloadManager 每 2s 轮询 processDownloadQueue()
  → 取队列中第一个 pending → status→downloading
  → fetchImageBlob(url) → /api/proxy-image → 代理下载
  → completeDownload(id, blob) → status→completed，blob 写入 downloads store
  → 启动时自动恢复 stuck 在 downloading 状态的记录
```

### 5. 概览状态恢复

```
离开 OverviewPage → unmount → dispatch SAVE_OVERVIEW_STATE（保存 currentPage / scrollTop）
离开 PreviewPage（仅 source=overview 时）→ unmount → dispatch SAVE_OVERVIEW_STATE（保存 currentPreviewId / currentPreviewPage，使用退出时最后查看的 imageId 作为恢复锚点）
返回 OverviewPage → mount → 读取 state.overviewState
  → 根据 currentPreviewId 找到对应页码
  → loadPage 目标页 + preloadAround
  → 恢复滚动位置或滚动到上次查看的图片
```

---

## PWA 配置

### Cache 策略

| 缓存目标 | 策略 | 说明 |
| --- | --- | --- |
| 静态资源 (`*.{js,css,html,svg,png,ico}`) | Precache | 构建时预缓存，首次加载后离线可用 |
| `konachan.net/*` 图片 | StaleWhileRevalidate | 运行时缓存，最多 200 条，1 周过期 |

### 更新策略

`registerType: 'autoUpdate'` —— Service Worker 检测到新版本后自动更新，无需用户手动刷新。

### Manifest

由 `vite-plugin-pwa` 在构建时注入，字段定义在 `vite.config.ts` 中。`public/manifest.json` 作为 fallback 保留。

---

## CSS 选择器配置（server/parser.ts）

> ⚠️ **关键待办**：`server/parser.ts` 中的 CSS 选择器是占位值，基于常见图片板布局编写。当前确认：

**概览页（`parseOverview`）**：
| 目标 | 当前选择器 | 状态 |
| --- | --- | --- |
| 图片列表容器 | `#post-list-posts li[id^="p"]` | TODO — 需验证 konachan.net 实际 DOM |
| 缩略图链接 | `.inner a.thumb` | TODO |
| 缩略图 img | `.inner a.thumb img.preview` | TODO |
| 下一页 | `.pagination .next, .next_page, a[rel="next"], .next` | TODO |
| 标签提取 | 从 img alt 属性正则 `Tags:\s*(.+?)\s+User:` | TODO |

**预览页（`parsePreview`）**：
| 目标 | 当前选择器 | 状态 |
| --- | --- | --- |
| 预览大图 | `#image` | TODO |
| 原图下载链接 | `#png` 或 `#highres` | TODO |
| 标签列表 | `#tag-sidebar li` → `a:eq(1)` 文本 | TODO |
| 元数据（尺寸/来源/分级） | `#stats ul li` 正则匹配 | TODO |
| 文件大小 | `#png` / `#highres` 文本正则 | TODO |

如果上游页面结构与选择器不匹配，接口将返回空图片列表或不完整详情。整改步骤：

1. 在浏览器中打开 `https://konachan.net/post?page=1` 和 `https://konachan.net/post/show/<id>`
2. 使用 DevTools 审查实际 DOM 结构
3. 更新 `server/parser.ts` 中对应的选择器和正则
4. 通过 `curl http://localhost:3001/api/overview?page=1` 验证返回数据

---

## 已知限制与排障

- **解析器选择器**：`server/parser.ts` 中的选择器是占位值。如果上游页面结构与当前选择器不匹配，接口可能返回空图片列表或不完整详情，需要按实际 HTML 更新解析规则。
- **上游网络**：服务器必须能够访问 `konachan.net`；上游网络错误会使 API 返回 HTTP 500。爬取超时 15s，图片代理超时 30s。
- **SPA 路由**：若直接访问 `/favorites` 等路由出现 404，请确认请求经过本项目的 Express 服务，或由其他 Web 服务器配置 SPA 回退。
- **PWA 要求**：若 PWA 无法安装或 Service Worker 未注册，请确认使用 HTTPS、浏览器支持 PWA，并检查 `dist/sw.js` 是否可访问。
- **代理滥用**：`/api/proxy-image` 已内置域名白名单（仅 `konachan.net`）和 50MB 大小限制。当前 User-Agent 为固定 Chrome 131 伪装。公开部署前建议进一步加固：请求频率限制、响应超时、更严格的 Content-Type 校验。
- **收藏/下载与缓存独立**：收藏和下载存储在独立的 IndexedDB store 中，不会随图片缓存驱逐而丢失。但如果用户清除站点数据，所有本地数据（包括收藏和下载）将被删除。
- **开发环境 Service Worker**：开发模式下 Service Worker 可能缓存 API 请求导致数据不更新。`main.tsx` 中包含已注释的 DEV 模式 SW 清理逻辑，遇到问题时可以取消注释。
- **TypeScript 服务端**：`npm start` 使用 `tsx` 直接运行 `.ts` 文件，在 Vite 构建流程之外。生产环境不要 `--omit=dev`。

---

## 关键常量

定义在 `src/utils/constants.ts`：

| 常量 | 值 | 说明 |
| --- | --- | --- |
| `DEFAULT_OVERVIEW_CACHE_PAGES` | `1` | 概览页默认前后保留页数 |
| `DEFAULT_PREVIEW_CACHE_COUNT` | `3` | 预览默认前后保留图片数 |
| `MIN_ZOOM` | `0.2` | 最小缩放比例 |
| `MAX_ZOOM` | `5.0` | 最大缩放比例 |
| `SWIPE_THRESHOLD_PX` | `50` | 滑动判断最小像素 |
| `SWIPE_VELOCITY_THRESHOLD` | `0.3` px/ms | 滑动判断最小速度 |
| `OVERSCROLL_MAX` | `100` | 允许的最大过滚动像素 |
| `DOUBLE_TAP_ZOOM` | `2.0` | 双击缩放目标倍数 |
| `COLUMN_BREAKPOINTS` | mobile:2, tablet:3, desktop:4 | 瀑布流列数断点 |

---

## 构建验证

本项目已使用以下命令成功完成生产构建：

```bash
npm run build
```

构建会在 `dist/` 中生成压缩后的 JavaScript、CSS、Manifest、`sw.js` 和 Workbox 运行文件。
