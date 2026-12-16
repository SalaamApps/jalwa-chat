import { defaultFilter } from 'cmdk'

/**
 * A cmdk filter that matches an item by its keywords alone, such as a room's name. Its value is an id, to tell two
 * with the same name apart, and an id's letters would otherwise match almost any short search.
 */
const filterByKeywords = (value: string, search: string, keywords?: string[]) =>
  defaultFilter(keywords?.length ? keywords.join(' ') : value, search)

export default filterByKeywords
