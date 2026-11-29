# Android APK 开发

Android 客户端源码和 Expo 配置位于 [`packages/app`](../packages/app/README.md#android-apk-development)。Expo 在构建时生成 `packages/app/android/` Gradle 工程。

- [Android SDK、JDK、签名及 APK 构建说明](../docs/android.md)
- [Expo 应用配置](../packages/app/app.config.js)
- [GitHub Actions APK 构建流程](../.github/workflows/android-apk-release.yml)

从仓库根目录安装依赖并启动调试版：

```sh
npm ci
npm run dev:android --workspace=@getpaseo/app
```
