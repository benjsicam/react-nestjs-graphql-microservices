import { createUnionType, Field, Float, Int, ObjectType, registerEnumType } from '@nestjs/graphql'

import { PageInfo } from '../commons/commons.model'
import { Comment } from '../comments/comment.model'
import { Post } from '../posts/post.model'
import { User } from '../users/user.model'

export enum SearchType {
  comment = 'comment',
  post = 'post',
  user = 'user'
}

registerEnumType(SearchType, { name: 'SearchType', description: 'The kinds of records a search finds' })

export enum SearchSort {
  newest = 'newest',
  relevance = 'relevance'
}

registerEnumType(SearchSort, { name: 'SearchSort', description: 'The order of search results' })

@ObjectType({ description: 'A part of a highlighted field: the text between two matches, or a match' })
export class HighlightPart {
  @Field()
  match: boolean

  @Field()
  text: string
}

@ObjectType({ description: 'A field of a search result, around the parts that match the query' })
export class Highlight {
  @Field({ description: 'title, name, body or text' })
  field: string

  @Field(() => [HighlightPart])
  parts: HighlightPart[]
}

/**
 * The records the services return are plain objects, so the search resolver gives each node the class of its type,
 * which tells the three apart here.
 */
export const SearchResult = createUnionType({
  name: 'SearchResult',
  description: 'A record that a search finds',
  types: () => [Comment, Post, User] as const,
  resolveType: (node: Comment | Post | User) => {
    if (node instanceof Comment) return Comment
    if (node instanceof Post) return Post

    return User
  }
})

@ObjectType()
export class SearchEdge {
  @Field()
  cursor: string

  @Field(() => [Highlight], { description: 'The fields of the record that match the query, with the matches marked' })
  highlights: Highlight[]

  @Field(() => SearchResult)
  node: Comment | Post | User

  @Field(() => Float, { description: 'How well the record matches the query, whatever the sort: higher is better' })
  score: number
}

@ObjectType()
export class SearchConnection {
  @Field(() => [SearchEdge])
  edges: SearchEdge[]

  @Field(() => PageInfo)
  pageInfo: PageInfo

  @Field(() => Int, { description: 'How many records the search finds, on every page' })
  totalCount: number
}
