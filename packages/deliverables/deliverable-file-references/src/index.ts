/** Shared file-delivery guidance for clients that render desktop-style file references. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-system-prompt'

/** Stable Loader identity. */
export const name = 'deliverable-file-references'

/** Prompt registry shared by the Web and SDK desktop compositions. */
export const inject = ['systemPrompt']

/** Static Web guidance for primary outputs and existing-file references. */
const FILE_REFERENCE_PROMPT = 'Prefer showing primary results in your final response with a brief explanation. '
  + 'Use ![Description](</absolute/path/to/image.png>) for an image and [Description](</absolute/path/to/image.png>) when listing files. '
  + 'Enclose Markdown file destinations in angle brackets, especially paths containing spaces. '
  + 'Do not call present just to list edited source files; use present for complete deliverables such as images, Office documents, spreadsheets, or slide decks when separate access helps. '
  + 'Outside code, link every mention of an existing file, including repeats and tables, to its absolute path, appending #L24 or #L24-L30 for known lines. '
  + 'Label links with the filename or a short distinguishing alias, not full paths; when locations matter append :24 or :24-30.'

/**
 * Register the desktop file-reference guidance without mounting a GUI.
 * @param ctx - context carrying the prompt registry.
 */
export function apply(ctx: Context): void {
  ctx.systemPrompt.section({
    name: 'ui:deliverable-file-references',
    order: ctx.systemPrompt.getSectionOrder('DELIVERABLE_FILE_REFERENCES'),
    text: FILE_REFERENCE_PROMPT,
    retirement: 'The instructions for ui:deliverable-file-references no longer apply.',
  })
}
