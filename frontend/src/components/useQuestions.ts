/**
 * useQuestions.ts
 * -----------------------------------------------------------------------------
 * WHAT THIS FILE DOES
 * - Encapsulates ALL business logic for question management (UI-agnostic):
 *   - Load question banks from /public/question_bank/*.json
 *   - Add questions (manual plain & from bank), remove questions
 *   - Build the session payload used by routing/export/backend
 *   - Import/Export questions as JSON (contract: { questions:[{ type, sourceId, data }] })
 *   - Normalize plain questions to ensure `marking_criteria: []` exists
 * - Provides a simple API (hook return values) for the page & panel components.
 *
 * BACKEND-RELATED NOTES
 * - This hook DEFINES the payload contract consumed by the backend/router:
 *     type SessionPayload = { questions: Array<{ type, sourceId, data }> }
 *   where `data` is the FULL original question object (including marking_criteria for plain).
 * - It does NOT call the backend itself. You can POST `buildSessionPayload()` result to your API.
 * - If backend payload changes, update: `SessionPayload`, normalization logic, and related types.
 * - Import expects the exact same shape that export produces.
 * -----------------------------------------------------------------------------
 */

import { useEffect, useMemo, useState } from 'react';

/** -------------------- Types & Contracts -------------------- */
export type QType = 'plain' | 'mcq' | 'order' | 'dropdown'

export type MarkingCriterion = { points: number; criterion: string; details: string }

export type PlainItem = {
  id: string
  title?: string
  scenario?: string
  questionText?: string
  marking_criteria?: MarkingCriterion[]
}
export type McqItem = { id: string; question: string; options: string[]; answerIndex: number }
export type OrderItem = { id: string; instruction: string; options: string[]; correctOrderIndex: number[] }
export type DropdownPair = { prompt: string; options: string[]; answerIndex: number }
export type DropdownItem = { id: string; instruction: string; pairs: DropdownPair[] }

export type PlainBank = { type: 'plain'; version: number; items: PlainItem[] }
export type McqBank = { type: 'mcq'; version: number; items: McqItem[] }
export type OrderBank = { type: 'order'; version: number; items: OrderItem[] }
export type DropdownBank = { type: 'dropdown'; version: number; items: DropdownItem[] }
export type Banks = { plain: PlainBank; mcq: McqBank; order: OrderBank; dropdown: DropdownBank }

export type SelectedQuestion = {
  id: string
  type: QType
  sourceId: string
  content: string
  payload: PlainItem | McqItem | OrderItem | DropdownItem
}

export type SessionPayload = {
  questions: Array<{
    type: QType
    sourceId: string
    data: PlainItem | McqItem | OrderItem | DropdownItem
  }>
}

export type Banner = { text: string; tone: 'success' | 'error' | 'info' }

/** -------------------- Hook -------------------- */

const BASE = `${import.meta.env.BASE_URL}question_bank`
const MAX_PREVIEW_LEN = 160
const LOCAL_STORAGE_KEY_QUESTIONS = 'selectedQuestions'

function nextId(): string {
  return Math.random().toString(36).slice(2)
}

type UseQuestionsOpts = {
  onBanner?: (b: Banner) => void
}

export function useQuestions(opts?: UseQuestionsOpts) {
  const onBanner = opts?.onBanner

  const [banks, setBanks] = useState<Banks | null>(null)

  // Initialize questions from sessionStorage or an empty array
  const [questions, setQuestions] = useState<SelectedQuestion[]>(() => {
    try {
      const stored = sessionStorage.getItem(LOCAL_STORAGE_KEY_QUESTIONS)
      if (stored) {
        const parsed = JSON.parse(stored) as SelectedQuestion[]
        return parsed
      }
    } catch (_e) {
      console.error('Failed to load questions from sessionStorage', _e)
    }
    return []
  })

  // keep a set of used source ids to avoid duplicates, derived from current questions
  const usedIds = useMemo(() => {
    const ids = new Set<string>()
    questions.forEach(q => q.sourceId && ids.add(q.sourceId))
    return ids
  }, [questions])

  /** Persist questions to sessionStorage whenever they change */
  useEffect(() => {
    try {
      sessionStorage.setItem(LOCAL_STORAGE_KEY_QUESTIONS, JSON.stringify(questions))
    } catch (_e) {
      console.error('Failed to save questions to sessionStorage', _e)
    }
  }, [questions])

  /** Load banks once */
  useEffect(() => {
    const loadBanks = async () => {
      try {
        const [plain, mcq, order, dropdown] = await Promise.all([
          fetch(`${BASE}/plain.json`, { cache: 'no-cache' }).then(r => r.json()),
          fetch(`${BASE}/mcq.json`, { cache: 'no-cache' }).then(r => r.json()),
          fetch(`${BASE}/order.json`, { cache: 'no-cache' }).then(r => r.json()),
          fetch(`${BASE}/dropdown.json`, { cache: 'no-cache' }).then(r => r.json()),
        ])
        setBanks({ plain, mcq, order, dropdown })
      } catch (e) {
        console.error('Failed to load question banks', e)
        onBanner?.({ text: 'Failed to load question banks.', tone: 'error' })
      }
    }
    loadBanks()
  }, [onBanner])

  /** Helpers */
  function pickRandomUnused<T extends { id: string }>(items: T[]): T | null {
    const pool = items.filter(it => !usedIds.has(it.id))
    if (pool.length === 0) return null
    return pool[Math.floor(Math.random() * pool.length)]
  }

  function toSelected(
    type: QType,
    bankItem: PlainItem | McqItem | OrderItem | DropdownItem,
  ): SelectedQuestion {
    let preview = ''
    let payload: PlainItem | McqItem | OrderItem | DropdownItem = bankItem as PlainItem | McqItem | OrderItem | DropdownItem
    switch (type) {
      case 'plain': {
        const normalized: PlainItem = { ...bankItem }
        if (!Array.isArray(normalized.marking_criteria)) normalized.marking_criteria = []
        payload = normalized
        preview = normalized.title || ''
        break
      }
      case 'mcq':
        preview = (bankItem as McqItem).question
        break
      case 'order':
      case 'dropdown':
        preview = (bankItem as OrderItem | DropdownItem).instruction
        break
    }
    const short = typeof preview === 'string' && preview.length > MAX_PREVIEW_LEN
      ? preview.slice(0, MAX_PREVIEW_LEN - 3) + '…'
      : preview

    return {
      id: nextId(),
      type,
      sourceId: bankItem.id ?? `manual-${nextId()}`,
      content: short,
      payload,
    }
  }

  function toSelectedFromData(
    type: QType,
    sourceId: string | undefined,
    data: PlainItem | McqItem | OrderItem | DropdownItem,
  ): SelectedQuestion {
    let preview = ''
    if (type === 'plain') {
      const normalized: PlainItem = { ...(data as PlainItem) }
      if (!Array.isArray(normalized.marking_criteria)) normalized.marking_criteria = []
      preview = normalized.title || normalized.questionText || normalized.scenario || ''
      data = normalized
    }
    else if (type === 'mcq') preview = (data as McqItem).question
    else preview = (data as OrderItem | DropdownItem).instruction
    const short = typeof preview === 'string' && preview.length > MAX_PREVIEW_LEN
      ? preview.slice(0, MAX_PREVIEW_LEN - 3) + '…'
      : preview
    const sid = sourceId ?? (data as PlainItem | McqItem | OrderItem | DropdownItem)?.id ?? `imported-${nextId()}`
    return { id: nextId(), type, sourceId: sid, content: short, payload: data }
  }

  /** Public API */

  function addManualPlain(title: string, scenario: string, questionText: string, criteria?: MarkingCriterion[]) {
    const manual: PlainItem = {
      id: `manual-${nextId()}`,
      title: title?.trim() || undefined,
      scenario: scenario?.trim() || undefined,
      questionText: questionText?.trim() || undefined,
      marking_criteria: Array.isArray(criteria) ? criteria : [],
    }
    usedIds.add(manual.id)
    setQuestions(prev => [...prev, toSelected('plain', manual)])
    onBanner?.({ text: 'Added a Free Response question.', tone: 'success' })
  }

  function addManualMcq(question: string, options: string[], answerIndex: number) {
    const manual: McqItem = { id: `manual-${nextId()}`, question, options, answerIndex } // Use provided answerIndex
    usedIds.add(manual.id)
    setQuestions(prev => [...prev, toSelected('mcq', manual)])
    onBanner?.({ text: 'Added a multiple choice question.', tone: 'success' })
  }

  function addFromBank(type: QType) {
    if (!banks) return
    let chosen: PlainItem | McqItem | OrderItem | DropdownItem | null = null
    if (type === 'plain') chosen = pickRandomUnused(banks.plain.items)
    if (type === 'mcq') chosen = pickRandomUnused(banks.mcq.items)
    if (type === 'order') chosen = pickRandomUnused(banks.order.items)
    if (type === 'dropdown') chosen = pickRandomUnused(banks.dropdown.items)

    if (!chosen) {
      onBanner?.({ text: `No more ${type.toUpperCase()} questions available.`, tone: 'info' })
      return
    }
    usedIds.add(chosen.id)
    setQuestions(prev => [...prev, toSelected(type, chosen)])
    onBanner?.({ text: `Added a ${type.toUpperCase()} question.`, tone: 'success' })
  }

  function removeSelected(id: string) {
    setQuestions(prev => {
      const target = prev.find(q => q.id === id)
      if (target) usedIds.delete(target.sourceId)
      return prev.filter(q => q.id !== id)
    })
    onBanner?.({ text: 'Removed a question.', tone: 'info' })
  }

  /** New: reorder by moving item from index -> to index */
  function reorderSelected(from: number, to: number) {
    setQuestions(prev => {
      if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev
      const arr = [...prev]
      const [moved] = arr.splice(from, 1)
      arr.splice(to, 0, moved)
      return arr
    })
  }

  /** Compute the display preview for a question's payloda */
  function previewFor(type: QType, data: PlainItem | McqItem | OrderItem | DropdownItem): string {
    let preview = ''
    if (type === 'plain') {
      const p = data as PlainItem
      preview = p.title || p.questionText || p.scenario || ''
    } else if (type === 'mcq') {
      preview = (data as McqItem).question
    } else {
      preview = (data as OrderItem | DropdownItem).instruction
    }
    return typeof preview === 'string' && preview.length > MAX_PREVIEW_LEN ? preview.slice(0, MAX_PREVIEW_LEN - 3) + '...' : preview
  }

  /** Update existing free response question */
  function updatePlain(
    id: string,
    title: string,
    scenario: string,
    questionText: string,
    criteria: MarkingCriterion[] = []
  ) {
    setQuestions(prev =>
      prev.map(q => {
        if (q.id !== id || q.type !== 'plain') return q
        const updated: PlainItem = {
          ...(q.payload as PlainItem),
          title: title?.trim() || undefined,
          scenario: scenario?.trim() || undefined,
          questionText: questionText?.trim() || undefined,
          marking_criteria: Array.isArray(criteria) ? criteria : [],
        }
        return { ...q, payload: updated, content: previewFor('plain', updated)}
      })
    )
    onBanner?.({ text: 'Updated Free response question.', tone: 'success'})
  }

  /** Update MCQ question */
  function updateMcq(
    id: string,
    question: string,
    options: string[],
    answerIndex: number
  ) {
    const filtered = options.map(o => o.trim()).filter(Boolean)
    setQuestions(prev => 
      prev.map(q => {
        if (q.id !== id || q.type !== 'mcq') return q
        const updated: McqItem = {
          ...(q.payload as McqItem),
          question,
          options: filtered,
          answerIndex,
        }
        return {...q, payload: updated, content: previewFor('mcq', updated)}
      })
    )
    onBanner?.({ text: 'Updated MCQ question.', tone: 'success'})
  }

  function clearQuestions() {
    try {
      sessionStorage.removeItem(LOCAL_STORAGE_KEY_QUESTIONS)
      setQuestions([]) // Reset questions state to empty array
      onBanner?.({ text: 'Cleared all questions from session.', tone: 'info' })
    } catch (_e) {
      console.error('Failed to clear questions from sessionStorage', _e)
      onBanner?.({ text: 'Failed to clear questions.', tone: 'error' })
    }
  }

  function getFullText(q: SelectedQuestion): string {
    if (q.type === 'plain') {
      const p = q.payload as PlainItem
      const title = p.title || 'Untitled'
      const scenario = p.scenario || ''
      const question = p.questionText || ''
      return [title, scenario, question].filter(Boolean).join('\n\n')
    }
    if (q.type === 'mcq') {
      const p = q.payload as McqItem
      const opts = p.options.map((o, i) => {
        const prefix = String.fromCharCode(65 + i)
        return i === p.answerIndex ? `${prefix}. ${o} (Correct)` : `${prefix}. ${o}`
      }).join('\n')
      return `${p.question}\n\n${opts}`
    }
    if (q.type === 'order') {
      const p = q.payload as OrderItem
      return `${p.instruction}\n- ${p.options.join('\n- ')}`
    }
    const p = q.payload as DropdownItem
    const prompts = p.pairs.map(pair => `• ${pair.prompt}`).join('\n')
    return `${p.instruction}\n${prompts}`
  }

  function buildSessionPayload(): SessionPayload {
    return {
      questions: questions.map(q => {
        const data = { ...(q.payload as PlainItem | McqItem | OrderItem | DropdownItem) } as PlainItem | McqItem | OrderItem | DropdownItem
        if (q.type === 'plain') {
          const p = data as PlainItem
          if (!Array.isArray(p.marking_criteria)) p.marking_criteria = []
        }
        return { type: q.type, sourceId: q.sourceId, data }
      }),
    }
  }

  async function importFromFile(file: File) {
    const isJson = file.type === 'application/json' || /\.json$/i.test(file.name || '')
    if (!isJson) {
      onBanner?.({ text: 'Please select a .json file.', tone: 'error' })
      return
    }
    try {
      const text = await file.text()
      const obj = JSON.parse(text)
      if (!obj || !Array.isArray(obj.questions)) {
        onBanner?.({ text: 'Invalid format. Expected: { "questions": [...] }', tone: 'error' })
        return
      }
      const imported: SelectedQuestion[] = []
      for (const q of obj.questions as SessionPayload['questions']) {
        if (!q?.type || !q?.data) continue
        const candidate = toSelectedFromData(q.type, q.sourceId, q.data)
        if (candidate.sourceId && !usedIds.has(candidate.sourceId)) {
          usedIds.add(candidate.sourceId)
          imported.push(candidate)
        }
      }
      if (imported.length === 0) {
        onBanner?.({ text: 'Nothing to import (all items are duplicates or invalid).', tone: 'info' })
        return
      }
      setQuestions(prev => [...prev, ...imported])
      onBanner?.({ text: `Imported ${imported.length} question(s).`, tone: 'success' })
    } catch (e) {
      console.error(e)
      onBanner?.({ text: 'Invalid JSON content.', tone: 'error' })
    }
  }

  function exportCurrent() {
    const payload = buildSessionPayload()
    const out = { _meta: { exportedAt: new Date().toISOString(), source: 'CreateGamePage' }, ...payload }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `questions-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    onBanner?.({ text: 'Exported current questions.', tone: 'success' })
  }

  return {
    banks,
    questions,
    addFromBank,
    addManualPlain,
    removeSelected,
    getFullText,
    buildSessionPayload,
    importFromFile,
    exportCurrent,
    addManualMcq,
    reorderSelected,
    updatePlain,
    updateMcq,
    clearQuestions, // Export the new clearQuestions function
  }
}

/**
 * Map internal type to human-friendly label for UI chips and menus.
 */
export function labelForType(type: QType): string {
  switch (type) {
    case 'plain':
      return 'Free Response'
    case 'mcq':
      return 'Multiple Choice'
    case 'order':
      return 'Ordering'
    case 'dropdown':
      return 'Dropdown'
    default:
      return type
  }
}
