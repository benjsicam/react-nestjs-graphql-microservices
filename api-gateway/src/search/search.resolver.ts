import { status } from '@grpc/grpc-js'
import { Inject, OnModuleInit, UseGuards } from '@nestjs/common'
import { ClientGrpcProxy } from '@nestjs/microservices'
import { Args, Context, Info, Query, Resolver } from '@nestjs/graphql'
import { FastifyRequest } from 'fastify'
import { GraphQLError, GraphQLResolveInfo } from 'graphql'
import { PinoLogger } from 'nestjs-pino'
import { lastValueFrom } from 'rxjs'

import { GqlOptionalAuthGuard } from '../auth/gql-optional-auth.guard'
import { RateLimiter } from '../auth/rate-limiter'
import { CurrentUser } from '../auth/user.decorator'
import { Comment } from '../comments/comment.model'
import { isCommentVisibleTo } from '../comments/comment-visibility'
import { ERROR_CODES, ERROR_MESSAGES, userInputError } from '../graphql/errors'
import { checkLength, LIMITS } from '../graphql/input-limits'
import { DataLoaders, OperationLoaders } from '../loaders/data-loaders'
import { isVisibleTo, Post } from '../posts/post.model'
import { User } from '../users/user.model'
import { SearchArgs } from './search.args'
import { RecordType, ISearchHit, ISearchService, SearchSortName } from './search.interface'
import { SearchConnection, SearchEdge, SearchSort, SearchType } from './search.model'
import { DEFAULT_SEARCH_PAGE_SIZE, MAX_SEARCH_PAGE_SIZE, SEARCH_SERVICE, SEARCH_SERVICE_CLIENT } from './search.constants'

const RECORD_TYPES: Record<SearchType, RecordType> = {
  [SearchType.post]: 'RECORD_TYPE_POST',
  [SearchType.comment]: 'RECORD_TYPE_COMMENT',
  [SearchType.user]: 'RECORD_TYPE_USER'
}

const SORTS: Record<SearchSort, SearchSortName> = {
  [SearchSort.relevance]: 'SEARCH_SORT_RELEVANCE',
  [SearchSort.newest]: 'SEARCH_SORT_NEWEST'
}

/** The gRPC statuses of a search-svc, or an OpenSearch, that is down or too slow for a moment. */
const UNAVAILABLE = new Set<number>([status.UNAVAILABLE, status.DEADLINE_EXCEEDED])

/** Whether a loader's error is that the record does not exist (any longer). */
const isMissing = (error: unknown): boolean => error instanceof GraphQLError && error.extensions.code === ERROR_CODES.NOT_FOUND

@Resolver(() => SearchConnection)
export class SearchResolver implements OnModuleInit {
  constructor(
    @Inject(SEARCH_SERVICE_CLIENT)
    private readonly searchServiceClient: ClientGrpcProxy,

    private readonly loaders: DataLoaders,

    private readonly rateLimiter: RateLimiter,

    private readonly logger: PinoLogger
  ) {
    logger.setContext(SearchResolver.name)
  }

  private searchService: ISearchService

  onModuleInit(): void {
    this.searchService = this.searchServiceClient.getService<ISearchService>(SEARCH_SERVICE)
  }

  /** The posts, comments and users (by name) that the viewer may see, through search-svc: sign-in is optional. */
  @Query(() => SearchConnection, {
    name: 'search',
    description:
      'Searches posts, comments and users (by name) with OpenSearch. q takes words (typos forgiven, the last one as a prefix), "exact phrases", -excluded words, either | or, and prefix*. A draft and its comments are found by their author only.'
  })
  @UseGuards(GqlOptionalAuthGuard)
  async search(
    @CurrentUser() viewer: User | undefined,
    @Args() { q, types, author, from, to, sort, first, after }: SearchArgs,
    @Context() context: { req: FastifyRequest },
    @Info() info: GraphQLResolveInfo
  ): Promise<SearchConnection> {
    const query = q.trim()

    checkLength('q', query, LIMITS.SEARCH_QUERY_MAX_LENGTH, 1)

    const size = first ?? DEFAULT_SEARCH_PAGE_SIZE

    if (size < 1 || size > MAX_SEARCH_PAGE_SIZE) throw userInputError(ERROR_MESSAGES.SEARCH_PAGE_SIZE_OUT_OF_RANGE(MAX_SEARCH_PAGE_SIZE))

    await this.rateLimiter.consume(['searchPerIp', context.req.ip])

    const payload = await lastValueFrom(
      this.searchService.search({
        query,
        types: (types ?? []).map((type) => RECORD_TYPES[type]),
        author: author ?? '',
        from: from?.toISOString() ?? '',
        to: to?.toISOString() ?? '',
        sort: SORTS[sort ?? SearchSort.relevance],
        first: size,
        after: after ?? '',
        viewer: viewer?.id ?? ''
      })
    ).catch((error: unknown) => {
      // Only search fails while OpenSearch or search-svc is down: the rest of the API does not need them
      if (UNAVAILABLE.has((error as { code?: number } | undefined)?.code)) {
        this.logger.warn({ err: error }, 'Search is unavailable')

        throw new GraphQLError(ERROR_MESSAGES.SEARCH_UNAVAILABLE, { extensions: { code: ERROR_CODES.SERVICE_UNAVAILABLE } })
      }

      throw error
    })

    // The gRPC loader gives every repeated field (arrays: true), an empty one included
    const { hits } = payload
    const edges = await this.edges(hits, viewer, this.loaders.of(context, info))

    return {
      edges,
      // The cursors are those of the hits searched, shown or not, so that the next page starts after them
      pageInfo: {
        startCursor: hits[0]?.cursor ?? '',
        endCursor: hits[hits.length - 1]?.cursor ?? '',
        hasNextPage: payload.hasNextPage === true,
        hasPreviousPage: Boolean(after)
      },
      // The hits left out are not counted either, so that a search whose records fit on one page counts what it shows,
      // and a record the viewer may not see adds nothing to the count
      totalCount: Math.max(0, Number(payload.totalCount ?? 0) - (hits.length - edges.length))
    }
  }

  /**
   * The records of the hits, in their order, read through the operation's loaders (one call per type). The index can
   * be a moment behind the records: a record deleted since is left out, and so is one that the viewer may no longer
   * see, as every other read of posts and comments checks.
   */
  private async edges(hits: ISearchHit[], viewer: User | undefined, loaders: OperationLoaders): Promise<SearchEdge[]> {
    // Every load starts before any is awaited, so that each loader batches the ids of its type into one call
    const nodes = await Promise.all(hits.map(async (hit) => this.node(hit, viewer, loaders).catch((error: unknown) => (isMissing(error) ? undefined : Promise.reject(error)))))

    return hits.flatMap((hit, index) => {
      const node = nodes[index]

      return node ? [{ cursor: hit.cursor, score: hit.score, highlights: hit.highlights, node }] : []
    })
  }

  /** The record of a hit, as an instance of its type (see SearchResult), or undefined when the viewer may not see it. */
  private async node(hit: ISearchHit, viewer: User | undefined, loaders: OperationLoaders): Promise<Comment | Post | User | undefined> {
    switch (hit.type) {
      case 'RECORD_TYPE_POST': {
        const post = await loaders.posts.load(hit.id)

        return isVisibleTo(post, viewer) ? Object.assign(new Post(), post) : undefined
      }
      case 'RECORD_TYPE_COMMENT': {
        const comment = await loaders.comments.load(hit.id)

        return isCommentVisibleTo(comment, viewer) ? Object.assign(new Comment(), comment) : undefined
      }
      case 'RECORD_TYPE_USER':
        return Object.assign(new User(), await loaders.users.load(hit.id))
      default:
        return undefined
    }
  }
}
