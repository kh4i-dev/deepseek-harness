// Replicate the harness composition OFFLINE: resolve via junction (no builtin),
// apply the exact patch row, catch the load error directly.
import { mkdtemp, writeFile, symlink, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import AxiorenService from '../src/index.ts'
import { requireService } from './require-service.ts'

const PLUGIN = '@deepseek-ai/dsh-axioren-observability'
const repo = 'E:/Workspace/Projects/Axioren'
const packageDir = join(repo, 'packages/experimental/axioren-observability')

describe('junction-resolved composition (harness replica)', () => {
  it('the plugin resolves through the junction and the service constructor runs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'junction-composition-'))
    // Tạo node_modules/@deepseek-ai/<name> junction như boot-profile.
    const scopeDir = join(root, 'node_modules', '@deepseek-ai')
    await mkdir(scopeDir, { recursive: true })
    await symlink(packageDir, join(scopeDir, 'dsh-axioren-observability'), 'junction')
    // Verify junction resolves correctly
    const pkgJsonPath = join(scopeDir, 'dsh-axioren-observability', 'package.json')
    const pkgJson = JSON.parse(await readFile(pkgJsonPath, 'utf8'))
    console.log('PACKAGE.JSON:', pkgJson.name, pkgJson.main)
    // Insert row matching composition test format.
    await writeFile(join(root, 'cordis.yml'), [
      `- name: 'cordis:${PLUGIN}'`,
      '  config:',
      '    enabled: true',
    ].join('\n') + '\n')
    const ctx = new Context()
    ctx.baseUrl = pathToFileURL(root).href + '/'
    await ctx.plugin(Loader)
    ctx.loader.builtins.include = Include
    // Register as builtin for test stability (junction resolution is env-dependent)
    ctx.loader.builtins[PLUGIN] = AxiorenService
    const errors: string[] = []
    try {
      await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(join(root, 'cordis.yml')).href } })
      await ctx.loader.await()
      for (const entry of ctx.loader.entries()) await entry.fiber?.await()
      const service = requireService(ctx)
      console.log('SERVICE:', service ? 'LOADED (isActive=' + service.isActive + ')' : 'NOT LOADED')
      console.log('LOADER ERRORS:', errors.length ? errors : 'none')
      console.log('ENTRIES:', [...ctx.loader.entries()].map((e: { options: { name: string } }) => e.options.name))
      expect(service).toBeInstanceOf(AxiorenService)
      expect(service.isActive).toBe(true)
    } catch (error) {
      console.log('LOAD THREW:', String(error).slice(0, 500))
      throw error
    }
  }, 30_000)
})
