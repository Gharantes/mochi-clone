/** Local calendar day, "YYYY-MM-DD". */
export type Day = string

export type Review = { date: Day; due: Day; interval?: number; remembered: boolean; rereview?: boolean; duration?: number }

export type FieldValue = string | number | boolean

export type Card = {
  id: string
  deckId: string
  templateId?: string
  content: string
  fields: Record<string, FieldValue>
  pos?: string
  archived?: boolean
  trashed?: boolean
  createdAt: number
  updatedAt: number
  /** Keyed by track: "" for the whole card, "1", "2"… for cloze groups. */
  reviews: Record<string, Review[]>
  missed: Record<string, boolean>
}

export type Deck = {
  id: string
  name: string
  parentId?: string
  templateId?: string
  sort: number
  archived?: boolean
  trashed?: boolean
}

export type Field = { id: string; name: string; type: string; multiline?: boolean }

/** The primary field always has the id "name". */
export type Template = { id: string; name: string; content: string; fields: Field[] }

export type Kinds = { deck: Deck; card: Card; template: Template }
export type Kind = keyof Kinds
export type Db = { [K in Kind]: Record<string, Kinds[K]> }
export type Ref = { kind: Kind; id: string }
