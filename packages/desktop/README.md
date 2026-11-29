# desktop

Electron desktop app for Paseo.

## Windows development

The fork adds this Windows portable-build entry point to the upstream desktop README.

- Electron main process and preload code live in [`src/`](src/). Packaging settings live in [`electron-builder.yml`](electron-builder.yml).
- Shared UI code lives in [`../app/src/`](../app/src/). The root desktop build exports and bundles it before packaging Electron.

On Windows, run these commands from the repository root with the Node.js version specified in the [root README](../../README.md#prerequisites):

```powershell
npm ci
npm run build:desktop -- --win portable --x64 --publish never '-c.portable.artifactName=Paseo-Portable-${version}-${arch}.${ext}'
```

The portable EXE is written to `packages/desktop/release/`. Verify that it starts, then update existing local shortcuts to launch the verified EXE and use its icon. If a shortcut uses a launcher script, update the executable path in the script while preserving its startup setup.
