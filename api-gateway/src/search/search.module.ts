import { join } from 'path'
import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { ClientGrpcProxy, ClientProxyFactory, Transport } from '@nestjs/microservices'

import { AuthModule } from '../auth/auth.module'
import { LoadersModule } from '../loaders/loaders.module'
import { grpcChannelOptions } from '../grpc/client-options'
import { ENV } from '../commons/env.constants'
import { SearchResolver } from './search.resolver'
import { SEARCH_PACKAGE, SEARCH_SERVICE_CLIENT } from './search.constants'

/**
 * The search query, answered by search-svc. It is left out of the readiness probe (see HealthModule): while search-svc
 * or OpenSearch is down only search fails, with SERVICE_UNAVAILABLE.
 */
@Module({
  imports: [ConfigModule, AuthModule, LoadersModule],
  providers: [
    SearchResolver,
    {
      provide: SEARCH_SERVICE_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): ClientGrpcProxy =>
        ClientProxyFactory.create({
          transport: Transport.GRPC,
          options: {
            url: configService.get<string>(ENV.SEARCH_SVC_URL),
            package: SEARCH_PACKAGE,
            protoPath: join(__dirname, '../_proto/search.proto'),
            // totalCount is an int64: a number, which a count of records never outgrows
            loader: { keepCase: true, enums: String, longs: Number, oneofs: true, arrays: true },
            channelOptions: grpcChannelOptions(configService.get<string>(ENV.GRPC_TIMEOUT_MS))
          }
        }) as ClientGrpcProxy
    }
  ]
})
export class SearchModule {}
