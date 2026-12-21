import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { CacheModule } from './cache/cache.module'
import { HealthModule } from './health/health.module'
import { LoggingModule } from './logging/logging.module'
import { TracingModule } from './tracing/tracing.module'
import { PrismaModule } from './prisma/prisma.module'
import { UsersModule } from './users/users.module'
import { SearchFeedModule } from './search/search-feed.module'

@Module({
  imports: [ConfigModule.forRoot(), LoggingModule, TracingModule, PrismaModule, CacheModule, HealthModule, UsersModule, SearchFeedModule]
})
export class AppModule {}
