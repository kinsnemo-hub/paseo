# Windows 客户端开发

Electron 主进程、预加载脚本和打包配置位于 [`packages/desktop`](../packages/desktop/README.md#windows-development)。Windows 界面使用 [`packages/app/src`](../packages/app/src/) 的共享源码，通过 Web 导出打包到 Electron。

- [Windows x64 免安装 EXE 构建和快捷方式更新](../packages/desktop/README.md#windows-development)
- [Electron Builder 配置](../packages/desktop/electron-builder.yml)
- [Electron 源码](../packages/desktop/src/)

免安装 EXE 输出到 `packages/desktop/release/`。验证启动后，将现有快捷方式的启动路径和图标更新到新产物。
