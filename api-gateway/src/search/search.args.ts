import { ArgsType, Field, ID, Int } from '@nestjs/graphql'

import { DateTime } from '../graphql/scalars'
import { DEFAULT_SEARCH_PAGE_SIZE } from './search.constants'
import { SearchSort, SearchType } from './search.model'

/** The arguments of the search query. The resolver checks q's length and first's range, as every implementation does. */
@ArgsType()
export class SearchArgs {
  @Field({ nullable: true, description: 'The cursor of the last result already read' })
  after?: string

  @Field(() => ID, { nullable: true, description: 'Only what this user wrote' })
  author?: string

  @Field(() => Int, { nullable: true, defaultValue: DEFAULT_SEARCH_PAGE_SIZE, description: '1 to 50' })
  first?: number

  // The DateTime scalar parses a value into a Date
  @Field(() => DateTime, { nullable: true, description: 'Only what was created from this time on' })
  from?: Date

  @Field({ description: '1 to 200 characters' })
  q: string

  @Field(() => SearchSort, { nullable: true, defaultValue: SearchSort.relevance })
  sort?: SearchSort

  @Field(() => DateTime, { nullable: true, description: 'Only what was created before this time' })
  to?: Date

  @Field(() => [SearchType], { nullable: true, description: 'The types to find: every type by default' })
  types?: SearchType[]
}
