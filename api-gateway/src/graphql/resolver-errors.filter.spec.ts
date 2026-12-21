import { describe, expect, it } from 'vitest'

import { ArgumentsHost } from '@nestjs/common'

import { ResolverErrorsFilter } from './resolver-errors.filter'

const graphql = { getType: () => 'graphql' } as unknown as ArgumentsHost

describe('ResolverErrorsFilter', () => {
  it('hands a resolver its own error back, for GraphQL to answer', () => {
    const error = new Error('boom')

    expect(new ResolverErrorsFilter().catch(error, graphql)).toBe(error)
  })

  // A resolver that returned the string would answer it as the field's value
  it('turns anything else thrown into an error', () => {
    expect(new ResolverErrorsFilter().catch('boom', graphql)).toEqual(new Error('boom'))
  })
})
