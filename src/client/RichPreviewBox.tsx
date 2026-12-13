/**
 * Safe, zero-dependency inline rich preview renderer for Markdown, JSON,
 * plain text, and images (`data:image/...` or HTTP(S) URLs). Rendered inside
 * resizable Viewer nodes on the canvas as well as in the Trace Inspector.
 */

import { Fragment, type ReactNode } from 'react'
import type { RichPreviewPayload } from '../types.ts'
import css from './NodeHarnessPage.module.css'

/** Render safe inline formatting (`**bold**`, `*italic*`, `` `code` ``) without raw HTML. */
function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/gu
  let lastIndex = 0
  let match = re.exec(text)
  let key = 0
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    key += 1
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key} className={css.inlineCode}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>)
    }
    lastIndex = match.index + token.length
    match = re.exec(text)
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

/** Lightweight block-level Markdown renderer (headings, lists, tables, code fences, paragraphs). */
function renderMarkdownBlocks(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/gu, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (trimmed.length === 0) {
      i += 1
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '')
        i += 1
      }
      if (i < lines.length) i += 1
      key += 1
      blocks.push(<pre key={key} className={css.mdCodeBlock}>{codeLines.join('\n')}</pre>)
      continue
    }

    // Headings (# .. ####)
    const heading = /^(#{1,4})\s+(.+)$/u.exec(trimmed)
    if (heading?.[1] !== undefined && heading[2] !== undefined) {
      key += 1
      const level = heading[1].length
      const cls = level === 1 ? css.mdH1 : level === 2 ? css.mdH2 : css.mdH3
      blocks.push(<div key={key} className={cls}>{renderInline(heading[2])}</div>)
      i += 1
      continue
    }

    // Pipe table
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/u.test((lines[i + 1] ?? '').trim())) {
      const parseCells = (row: string): string[] =>
        row.trim().slice(1, -1).split('|').map(cell => cell.trim())
      const header = parseCells(trimmed)
      i += 2
      const bodyRows: string[][] = []
      while (i < lines.length) {
        const nextRow = (lines[i] ?? '').trim()
        if (!nextRow.startsWith('|') || !nextRow.endsWith('|')) break
        bodyRows.push(parseCells(nextRow))
        i += 1
      }
      key += 1
      blocks.push(
        <div key={key} className={css.mdTableWrap}>
          <table className={css.mdTable}>
            <thead>
              <tr>{header.map((cell, ci) => <th key={ci}>{renderInline(cell)}</th>)}</tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{renderInline(cell)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Unordered list
    if (/^[-*+]\s+/u.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*+]\s+/u.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*+]\s+/u, ''))
        i += 1
      }
      key += 1
      blocks.push(
        <ul key={key} className={css.mdList}>
          {items.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ul>,
      )
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/u.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/u.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/u, ''))
        i += 1
      }
      key += 1
      blocks.push(
        <ol key={key} className={css.mdList}>
          {items.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ol>,
      )
      continue
    }

    // Paragraph
    const paraLines: string[] = [trimmed]
    i += 1
    while (i < lines.length) {
      const next = (lines[i] ?? '').trim()
      if (next.length === 0 || /^#{1,4}\s+/u.test(next) || /^[-*+]\s+/u.test(next) || /^\d+\.\s+/u.test(next) || next.startsWith('```') || next.startsWith('|')) {
        break
      }
      paraLines.push(next)
      i += 1
    }
    key += 1
    blocks.push(
      <p key={key} className={css.mdParagraph}>
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>,
    )
  }

  return blocks
}

export interface RichPreviewBoxProps {
  readonly preview: RichPreviewPayload
  readonly compact?: boolean
}

/** Renders formatted Markdown, JSON, plain text, or image previews cleanly. */
export function RichPreviewBox({ preview, compact = false }: RichPreviewBoxProps): ReactNode {
  const safeImageUrl = preview.imageUrl !== undefined && /^(?:data:image\/|https?:\/\/)/iu.test(preview.imageUrl)
    ? preview.imageUrl
    : undefined

  return (
    <div className={`${css.richPreviewContainer} ${compact ? css.richPreviewCompact : ''} nodrag nowheel`}>
      {preview.title !== undefined && preview.title.length > 0 && (
        <div className={css.richPreviewTitle}>{preview.title}</div>
      )}

      {preview.kind === 'image' && safeImageUrl !== undefined ? (
        <figure className={css.richPreviewFigure}>
          <img
            src={safeImageUrl}
            alt={preview.caption ?? preview.title ?? 'Generated image preview'}
            className={css.richPreviewImage}
          />
          {preview.caption !== undefined && (
            <figcaption className={css.richPreviewCaption}>{preview.caption}</figcaption>
          )}
        </figure>
      ) : preview.kind === 'json' || preview.kind === 'text' ? (
        <pre className={css.richPreviewPre}>{preview.content}</pre>
      ) : (
        <div className={css.richPreviewMarkdown}>
          {preview.content.trim().length > 0
            ? renderMarkdownBlocks(preview.content)
            : <span className={css.richPreviewEmpty}>No content yet — run workflow to preview output.</span>}
        </div>
      )}
    </div>
  )
}
