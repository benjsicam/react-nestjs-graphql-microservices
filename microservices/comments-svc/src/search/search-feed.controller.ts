import { Controller, Inject } from '@nestjs/common'
import { GrpcMethod } from '@nestjs/microservices'
import { context } from '@opentelemetry/api'
import { suppressTracing } from '@opentelemetry/core'

import { SEARCH_FEED_METHODS, SEARCH_FEED_SERVICE, SearchChange, SearchFeed } from './search-feed'

/** The token of the service's SearchFeed. */
export const SEARCH_FEED = 'SearchFeed'

/** The SearchFeedService that search-svc reads (see search-feed.ts). */
@Controller()
export class SearchFeedController {
  constructor(@Inject(SEARCH_FEED) private readonly feed: SearchFeed<unknown>) {}

  @GrpcMethod(SEARCH_FEED_SERVICE, SEARCH_FEED_METHODS.LIST_CHANGES)
  async listChanges({ pageSize }: { pageSize?: number }): Promise<{ changes: SearchChange[] }> {
    // search-svc reads the feed every second, mostly to find it empty: neither the call (see tracing.ts) nor its
    // queries are traced. A Prisma query runs when awaited, so it is awaited within the untraced context.
    return { changes: await context.with(suppressTracing(context.active()), async () => await this.feed.listChanges(pageSize)) }
  }

  @GrpcMethod(SEARCH_FEED_SERVICE, SEARCH_FEED_METHODS.ACK_CHANGES)
  async ackChanges({ sequences }: { sequences?: unknown[] }): Promise<Record<string, never>> {
    await this.feed.ackChanges(sequences)

    return {}
  }

  @GrpcMethod(SEARCH_FEED_SERVICE, SEARCH_FEED_METHODS.QUEUE_REINDEX)
  async queueReindex(): Promise<{ lastSequence: string }> {
    return { lastSequence: await this.feed.queueReindex() }
  }
}
