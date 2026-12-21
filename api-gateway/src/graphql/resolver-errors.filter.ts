import { ArgumentsHost, Catch } from '@nestjs/common'
import { BaseExceptionFilter } from '@nestjs/core'
import { GqlContextType } from '@nestjs/graphql'

/**
 * Hands every error that a resolver, or one of its guards, throws to GraphQL as it is. Without it, Nest's own handler
 * logs each one at error level with its stack before GraphQL sees it: a client's mistake (BAD_USER_INPUT,
 * UNAUTHENTICATED...) is not an error of the gateway, and maskError (see errors.ts) already logs the unexpected ones,
 * once, with the request id and the trace. The HTTP routes (health, GraphiQL) keep Nest's handling.
 */
@Catch()
export class ResolverErrorsFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): unknown {
    if (host.getType<GqlContextType>() !== 'graphql') return super.catch(exception, host)

    // GraphQL treats an Error that a resolver returns as thrown; anything else thrown would pass for a value
    return exception instanceof Error ? exception : new Error(String(exception))
  }
}
