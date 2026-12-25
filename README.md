# Devin Switch

Devin / Windsurf 多账号管理与自动切号扩展。切号不用重启 IDE。

## 功能

- 多种导入方式:`auth1_…` 令牌、`邮箱----密码`(批量)、`邮箱----密码----auth1_…`、`devin-session-token$…`、JSON,支持粘贴和文件导入
- 无感切号:通过 Devin 自带的 `codeium.windsurf-auth` 扩展登录,不修改 IDE 文件
- 额度监控:套餐(Max/Pro/Free)、日额度、周额度、重置倒计时、到期时间
- 自动切号:额度低于阈值时自动切到剩余最多的账号
- 两种视图:详细(进度条)和简约(圆环)
- 自动更新:读取本仓库最新 Release 里的 `.vsix`

## 安装

1. 到 [Releases](../../releases/latest) 下载 `devin-switch-x.y.z.vsix`
2. Devin 里打开扩展面板,选"从 VSIX 安装",装完重新加载窗口
3. 以后会自动检查更新(`devinSwitch.updateSource`,默认就是本仓库)

## 怎么拿到 auth1 令牌

验证码登录的账号没有密码,需要 `auth1` 令牌:

1. 浏览器登录 `app.devin.ai`
2. 开发者工具 → Application → Local Storage → `https://app.devin.ai`
3. 复制 `auth1_session` 里 `token` 字段的值(以 `auth1_` 开头),在扩展里导入

令牌是长期凭据,等同于登录态,请勿公开。

## 开发

```
npm test
npm run package
```

发布新版本:改 `package.json` 的 `version`,打包,在 GitHub 创建同名 tag 的 Release 并上传 `.vsix`。

## 说明

非官方项目,使用了未公开的接口,接口变化可能导致失效。请遵守 Windsurf/Devin 的服务条款,只管理你自己的账号。
