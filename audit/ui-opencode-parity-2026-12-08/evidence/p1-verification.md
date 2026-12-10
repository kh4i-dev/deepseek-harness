# P1 — Bỏ nhận diện DeepSeek Harness (bằng chứng)

Ngày: 2026-12-08 · Nhánh: `rust` · HEAD trước khi sửa: `34b3d5dd5e`

## 1. Bề mặt đã đổi

| Bề mặt | File | Trước | Sau |
|---|---|---|---|
| PWA manifest | `apps/web/public/manifest.webmanifest` | `DeepSeek Harness` / `DSH` | `Axioren` / `AXIO` |
| Web HTML | `apps/web/index.html` | `DSH Local Build`, apple title `DSH` | `Axioren`, apple title `Axioren` |
| Vite default title | `apps/web/vite.config.ts` | thay `<title>DSH Local Build</title>` | thay `<title>Axioren</title>` |
| Desktop product | `apps/desktop/scripts/electron-builder-config.mjs` | `productName: 'DeepSeek Harness'`, protocol name | `Axioren` |
| Desktop copy | `apps/desktop/src/locale.ts` (8 ngôn ngữ), `src/main.ts` (About), `cli/dsh`, `cli/dsh.cmd` | `DeepSeek Harness` | `Axioren` |
| Installer | `apps/desktop/installer/locales/*.json` (8), `restart-banner.h`, `restart-status.h`, `uninstall-report.h`, `extract-report.h` | `DeepSeek Harness` | `Axioren` |
| CLI | `apps/cli/src/args.ts`, `apps/cli/src/plugin.ts`, `apps/cli/tests/expected/launcher-help.txt` | mô tả + lỗi nhắc DSH harness | Axioren |
| Bundle CLI help | `packages/bundle/web-app/src/startup.ts`, `packages/bundle/sdk-app/src/index.ts` | `Serve the DeepSeek Harness browser UI` | `Serve the Axioren browser UI` |
| Client locale | `remote-connection` (8), `ui-plugin-manager` (8), `ui-settings-models.welcomeBody` (8), `ui-settings-account` (onboarding + expected), `ui-sidebar-documentpreview`, `experimental/cua`, `experimental/liveshare` | `DeepSeek Harness` | `Axioren` |
| Provider plugin locale | `packages/llm/llm-pi-ai/locale/*.json` (8) | mô tả plugin | Axioren |
| MCP OAuth | `packages/mcp/mcp-client/src/oauth.ts` `client_name` | `DeepSeek Harness` | `Axioren` |
| Build env profile `official` | `scripts/client-build-environment.ts` (+ spec), `scripts/dev-web.spec.ts` | `DSH_CLIENT_TITLE: 'DeepSeek Harness'` | `Axioren` |
| Docs sinh tự động | `docs/cli-help.md`, `docs/cli-help.zh.md` | — | render lại bằng `pnpm run gen-cli-help` |

## 2. Bằng chứng runtime (Web)

Chạy `pnpm dsh web --no-open` (port 3080) rồi chụp bằng Playwright headless.

`evidence/p1-web-report.json`:

```json
{
  "title": "Axioren",
  "appleTitle": "Axioren",
  "manifestName": "Axioren",
  "manifestShortName": "AXIO",
  "leakedVisibleText": [],
  "brandedVisibleText": ["Axioren", "Axioren", "Axioren"],
  "lightHash": "72e9bcae9d26df3e",
  "darkHash": "591ebdab33027c83"
}
```

- Ảnh: `p1-web-light.png`, `p1-web-dark.png` (hash khác nhau → theme thực sự đổi).
- Sidebar hiện `Axioren` + monogram `A`; nav còn `New Session / Automation tasks / Extensions / Workspaces` → việc của P5.

## 3. Kiểm chứng build/test

| Lệnh | Kết quả |
|---|---|
| `pnpm run typecheck` | PASS — 5/5 gate (Host Typert, host compiler, client compiler, host aggregate, client aggregate), 200.79s |
| `pnpm run build:artifacts` | PASS — 8/8 gate, `420 client artifact(s)`, Web build tạo `apps/web/dist` |
| `apps/web/dist/index.html` | `<title>Axioren</title>`, apple title `Axioren` (đọc trực tiếp sau build) |
| `apps/web/dist/manifest.webmanifest` | `"name": "Axioren"`, `"short_name": "AXIO"` |
| `vitest apps/web/tests/pwa-manifest.e2e.ts apps/web/tests/app-icons.spec.ts` | 20/20 pass |
| `vitest scripts/client-build-environment.client.spec.ts` | 12/12 pass |
| `vitest apps/desktop/tests/{command-management,crash-report,background-notice,cli-launcher,tray,quit-confirmation,installer-packaging,command-manager-flow}` | 49 pass, 3 skip |
| `vitest packages/client/{remote-connection,ui-plugin-manager,ui-settings-models}` | 990 pass, 3 fail (đã xác nhận **pre-existing**: `apply.client.spec.ts` fail y hệt khi stash thay đổi) |
| `vitest packages/client/ui-settings-account/tests packages/experimental/cua/tests` | `apply.client.spec.ts` fail 26 — **pre-existing** (stash baseline cũng 26), spec khác pass |
| `vitest apps/desktop/tests/main-startup.spec.ts` | 187 pass, 2 fail "gates Settings menu availability" — **pre-existing** (stash baseline y hệt) |
| `pnpm run gen-cli-help` | 7 help pages, 2 file ghi lại |

Ghi chú môi trường: `scripts/dev-web.spec.ts` fail `EPERM symlink` (Windows không cho tạo symlink) — không liên quan thay đổi.

## 4. Còn lại có chủ đích

- Tên provider thật (`DeepSeek Account`, `api.deepseek.com`, model `deepseek-*`) — provider, không phải nhận diện sản phẩm. P2 sẽ làm provider-neutral.
- Mô tả package npm `@deepseek-ai/dsh-*`, JSDoc nội bộ, `"owner": "DeepSeek Harness product design"` (attribution artwork).
- Prompt model-visible (`You are an AI agent powered by DeepSeek Harness.`, `Current DeepSeek Harness Web GUI URL`,
  `packages/bundle/web-app/presets/cordis.patch.yml`) — đổi sẽ vỡ snapshot cần API key; chuyển P6 (`test:snapshot:record`).
- Icon cá voi DeepSeek (`apps/desktop/resources/icon*.svg|png`, `apps/web/public/*.png`) — chuyển P5 (kèm regenerate + sửa
  giả định cấu trúc trong `render-app-icons.ts` và test safe-zone).
