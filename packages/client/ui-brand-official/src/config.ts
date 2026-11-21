/** Profile configuration shared by the Host and browser. */
import z from '@deepseek-ai/schemastery'
import type { Volatile } from '@deepseek-ai/cordis'
import type { ProductBrand } from './client/product-brand.ts'

/** Deployment-owned identity; absent configuration preserves the build's default branding. */
export interface Config {
  /** Shared title and logo for the assembled application. */
  productBrand?: ProductBrand | undefined
}

/** Validate product identity before installing its presenters. */
const productBrand = z.union([
  z.const(undefined),
  z.object({ title: z.string().min(1).required(), monogram: z.string().min(1).required(), logoUrl: z.string() }),
])

/** Validated browser presentation. */
export const Config: z<Config> = z.object({ productBrand })

/** Host reference projected by the existing settings service. */
export interface HostConfig {
  /** Deployment identity exposed to the browser. */
  productBrand: Volatile<ProductBrand | undefined>
}

/** Host schema exposing only the public product identity. */
export const HostConfig = z.object({ productBrand: productBrand.volatile() })
