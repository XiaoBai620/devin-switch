# Devin Switch 项目规则

Devin / Windsurf 多账号管理与自动切号扩展(VS Code 扩展,纯 JavaScript,无运行时依赖)。
仓库:https://github.com/XiaoBai620/devin-switch (公开,默认分支 `master`)

## 查历史与工作目录(不要问用户要)

- 唯一的开发目录是带 `.git` 的克隆:`C:\Users\XOS\Desktop\devin-switch-release`。改代码、提交、发布都在这里做。
- 当前目录没有 `.git`(例如 GitHub 下载的 ZIP 解压出来的 `devin-switch-master`)时,先 `git rev-parse --show-toplevel` 确认,
  然后改用上面的克隆;克隆不存在就 `git clone https://github.com/XiaoBai620/devin-switch.git` 到桌面,不要让用户去找。
- 查"以前改了什么 / 为什么这样改",自己执行,不要问用户:
  - 全部历史:`git log --format="%h %ad | %s" --date=short`
  - 某次改动:`git show <提交>`;某文件的历史:`git log -p -- src/<file>.js`
  - 某行是谁何时为何改的:`git blame src/<file>.js`;按内容找:`git log -S"关键字" --oneline`
  - 已发布版本:`git tag`、`gh release list`;对比两个版本:`git diff v0.3.7 v0.4.1 --stat`
- 改动前先 `git pull --ff-only`,确保克隆是最新的;提交信息写依据(改了什么、为什么),以后靠它回溯。
- 不再另建"备份文件夹",git 历史就是备份。

## 常用命令

- 测试:`npm test`(等同 `node --test test/*.test.js`;Node 24 下必须用 glob,不能写 `test/`)
- 打包:`npm run package`(用 `npx @vscode/vsce`,产物 `devin-switch-<version>.vsix`)
- 语法检查:`node --check src/<file>.js`

## 发布流程(每次改完都要走完,不要只提交)

1. 改代码,`npm test` 全部通过
2. 改 `package.json` 的 `version`(语义化版本,每次发布必须递增,更新检查靠它比较)
3. `npm run package`
4. `git add -A && git commit`(提交信息写依据:改了什么、为什么)
5. `git push origin master`
6. `gh release create vX.Y.Z devin-switch-X.Y.Z.vsix --title "vX.Y.Z" --notes "<中文更新说明>"`
   (tag 必须是 `v` + 版本号,Release 里必须带 `.vsix` 附件,否则自动更新找不到)
7. 清理旧的本地 `.vsix`(`*.vsix` 已在 `.gitignore`,不入库)

自动更新读的是 GitHub `releases/latest`:
- 版本检测走 `github.com/<repo>/releases/latest` 的重定向(`src/github.js`),不用 REST API:API 对同一 IP 每小时只给 60 次,超了就 HTTP 403
- 刚发布后 1~2 分钟内接口可能还返回上一个版本(缓存),不是 bug,稍后再检查
- 已安装的扩展启动后 15 秒检查一次,之后每 6 小时一次;面板底部有"检查更新"
- `devinSwitch.updateSource` 留空时使用 `package.json` 的 `repository` 地址,不要依赖设置项默认值(不重启不会刷新)

## 架构

| 文件 | 职责 |
|---|---|
| `src/extension.js` | 入口:命令、状态栏、自动切号循环、领导窗口租约、导入/导出 |
| `src/panel.js` | 侧边栏 webview(详细/简约两种视图,中文界面) |
| `src/devinApi.js` | 后端接口:PostAuth、一次性令牌、GetUserStatus、密码登录、账号探测 |
| `src/errors.js` | 错误分类(network/rate/server/flaky/auth/client)与分类型重试 |
| `src/switcher.js` | 切号:换出 `ott$` 令牌,调用 IDE 自带认证扩展 |
| `src/store.js` | 账号元数据存 `globalState`,凭据存 `SecretStorage`;含 v1→v2 迁移 |
| `src/importer.js` | 解析导入文本/JSON |
| `src/updater.js` / `src/github.js` / `src/version.js` | 自动更新(本地文件夹 / GitHub `owner/repo` / 清单网址) |
| `src/log.js` | 输出通道 "Devin Switch" |
| `src/proto.js` | 最小 protobuf 字符串字段编解码 |

## 已验证的关键事实(改动前先读)

- IDE 是 Devin 桌面版,数据目录 `%APPDATA%\Devin`,认证扩展 id 为 `codeium.windsurf-auth`。
  无感切号靠它导出的 API:`extensions.getExtension('codeium.windsurf-auth').activate()` 返回对象的
  `handleAuthToken(ott$…)`,内部完成 RegisterUser 并写入会话,不需要改 IDE 文件、不需要重启。
- 验证码登录的账号没有密码。长期凭据是 `auth1_…` 令牌:登录 `app.devin.ai` 后在
  `localStorage["auth1_session"].token`(字段 `{token,userId}`)。
- 凭据链:`auth1` → `WindsurfPostAuth`(请求头 `x-devin-auth1-token` 必须带,body 为 auth1 字符串字段)
  → `GetOneTimeAuthToken` → `ott$…` → IDE 的 `handleAuthToken`。
- 后端走 `https://web-backend.windsurf.com/exa.seat_management_pb.SeatManagementService`。
  `windsurf.com/_backend` 在部分网络下会连接超时,已弃用。
- 额度:`POST https://server.self-serve.windsurf.com/.../GetUserStatus`,`Authorization: Bearer <PostAuth 的 session>`,
  请求体 `metadata` 里 **必须带 `api_key`**(同一个 session),否则返回 400。
- 接口 JSON 会省略值为 0 的字段:日/周额度缺一个而另一个存在时,缺的按 0%(已耗尽)处理。
- 密码登录:`windsurf.com/_devin-auth/password/login`;先用 `/_devin-auth/connections` 探测账号是否有密码。

## 切号规则(不要放宽)

- 自动切号只在"成功查到额度、且低于阈值、且连续 2 次确认"时触发;**查询失败(任何错误)一律不切号**。
- 切号后冷却 5 分钟;只选没有错误且剩余额度高于阈值的账号。
- 多窗口共享同一份数据:只有持有租约(`devinSwitch.leader`)的窗口负责自动切号。
- 存储键带版本(`devinSwitch.v2.*`)。以后如果要彻底隔离旧版本,递增版本并迁移,旧凭据删除。

## 已踩过的坑

- 装了新版本但**没重载的旧窗口**会继续跑旧代码并乱切号(曾因此误判多次)。排查"莫名切号"先看
  `%APPDATA%\Devin\logs\<会话>\window*\exthost\output_logging_*\*Devin Switch.log` 各窗口的版本。
- 旧版本不认新加的保护逻辑,所以保护要靠数据层隔离(迁移 + 删除旧凭据),不能只靠新代码。
- webview 脚本放在 `panel.js` 的模板字符串里:脚本里的换行转义必须写成 `\\n`,否则 webview 语法错误。
  改完 `panel.js` 用 "生成 HTML → 取出 `<script>` → `node --check`" 验证。
- Python 往文件里写中文时用 UTF-8 并保留 LF;在 Git Bash 里不要给 `ego-browser nodejs -e` 传含反斜杠的 Windows 路径。

## 安全

- 不要把任何 `auth1_…`、`devin-session-token$…`、`ott$…`、邮箱密码写进代码、测试、日志、提交或对话。
  `accounts.local.txt`、`_ref/`、`*.vsix` 已在 `.gitignore`。
- 日志只记录邮箱、套餐、额度百分比和错误类型,不记录令牌。
- 测试用假数据(`a@x.com`、`auth1_zzz` 之类)。

## 修改约定

- 界面和提示一律中文。
- 不加兜底/降级的"静默失败":出错要么重试后明确报错,要么写日志。
- 新增行为要配单元测试(`test/`),涉及 `vscode` 的逻辑用桩对象做冒烟验证。
- 这是非官方工具,使用未公开接口,README 里的免责声明保持不变。
