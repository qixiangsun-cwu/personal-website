# 项目约定

## AI 动态内容语言

个人网站 AI 动态板块的对外内容一律使用中文：

- 发布（批准 `ai-news.pending.json` 之前）时，把所有非中文的 `title` 和
  `summary` 翻译成中文；
- `summary` 必须内容详尽：抓取原文补充细节，写成数句中文解释（关键数字、
  主体、影响），做到读者不点开原文也能了解大意；不得只是一两句简介；
- 翻译时把原标题写入 `title_en` 字段（抓取脚本已自动写入原始英文标题，
  用于跨日去重，避免翻译成中文后次日被当作新条目重复抓取）；
- 专有名词保留通用中文译名或原文（如 OpenAI、Gemini、Claude、arXiv），
  不强行直译；
- 论文标题按含义译成中文，可在必要时保留英文关键词。

## 每日审批流程（自动化 + 手动双通道）

### 自动化通道（默认）

由两个 Windows 计划任务每日自动运行，无需人工干预：

- `PersonalWebsite_AI_News_Daily` —— 每天 08:00 运行
  `scripts\update-ai-news.ps1 -Headless`，抓取 RSS 并生成 `ai-news.pending.json`；
  脚本内已加入 feed 抓取重试（`-MaxRetry` 默认 2 次，`-RetryIntervalSec` 默认 5 秒）
  与 infoq 占位过滤。
- `PersonalWebsite_AI_News_AutoPublish` —— 每天 09:30 运行
  `scripts\approve-ai-news.ps1 -Headless -AutoApprove`，把待审稿直接发布为
  `ai-news.json` 并推送到 GitHub；若无待审稿则无操作。

两个任务均开启 `RunOnlyIfNetworkAvailable`（网络不可用时不空跑）与
`RestartInterval=PT5M` / `RestartCount=3`（网络抖动时自动重试）。

### 手动通道（备选，优先于自动化）

如需人工审核（剔除同题、调整翻译等），在自动化发布前完成：

0. （推荐）摄取「腾讯研究院AI速递」当期：先用 websearch 搜索
   「腾讯研究院AI速递 yyyyMMdd」找到最新一期微信文章链接，然后运行
   `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\update-ai-news.ps1 -Headless -DigestUrl <链接>`
   把它解析进待审稿——该源每条已带 1/2/3 三要点中文摘要与原文链接
   （source=腾讯研究院AI速递，digest=true，section=生成式AI/前沿科技），
   已是中文无需翻译；重复运行安全（标题级去重会挡住同一期）。
   注意速递条目与 RSS 抓取的同题材条目可能同题不同文，审批时人工剔除一边；
   current 配额已放宽：速递源每期最多 6 条，普通 RSS 源仍每源 1 条。
   链接 host 支持三种：微信原文 mp.weixin.qq.com、镜像 aiexpress.news、
   搜狐镜像 www.sohu.com（搜狐剥掉了每条末尾的原文链接行，解析器会自动合成
   指向本页的 URL 行做条目终止符）。`-DigestUrl` 可逗号分隔多期一次摄取；
   补摄历史期（待审稿被当日重生成冲掉）可加 `-WindowDays 5` 放宽 RSS 抓取窗口。
1. 读取 `ai-news.pending.json`，与 `ai-news.json` 对比列出「本期新增」；
2. 把非中文条目翻译成中文，**必须写回 `ai-news.pending.json` 文件本身**
   （更新 `title` / `summary`，保留 `title_en`）——只在对话里展示译文无效：
   发布脚本是把待审稿整体复制为 `ai-news.json`，不读对话内容；
3. 发布前自检：待审稿中不得残留英文标题条目（可用脚本按
   `title -notmatch '[\u4e00-\u9fff]'` 校验）；
4. 在对话框里列出中文待审条目，等用户确认；
5. 用户回复「批准」后运行 `scripts\approve-ai-news.ps1 -Headless` 发布并推送；
   用户指定剔除某几条时，先从待审稿中删除再发布。

> 注：手动执行步骤 5 后会立即发布并清空 `ai-news.pending.json`，当天 09:30 的
> 自动化任务则因无待审稿而无操作，不产生重复发布。

## 视觉与前端约定

- 站点视觉以 `styles.css` 里的 OKLCH 设计令牌 + 毛玻璃（glassmorphism）为
  基准，改版应「在现有设计系统内做精致化」，不要另起一套配色或组件；
- 全站图标统一使用 Phosphor 线形图标（`<i class="ph ph-*">`，CDN 引入），
  不再用 emoji 当图标；新增图标时优先复用现有 `ph` 类；
- 移动端导航为汉堡菜单（`#navToggle` + `#navMobile`），新增一级导航项时
  `index.html` 里的桌面 `.nav-links` 与移动 `.nav-mobile` 两处都要同步；
- 修改 `styles.css` 或 `script.js` 后，记得同步提升 `index.html` 中对应
  `?v=` 缓存版本号（当前为 `20260903a`），避免浏览器缓存旧资源。
