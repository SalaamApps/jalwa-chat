import { inject } from 'vitest'

import createS3Storage from '../../src/infra/storage/createS3Storage.ts'
import { TEST_S3_CREDENTIALS } from './globalSetup.ts'

// Storage backed by the disposable S3-compatible container the test project started
const createTestStorage = () =>
  createS3Storage({
    endpoint: inject('s3Endpoint'),
    region: 'us-east-1',
    bucket: inject('s3Bucket'),
    forcePathStyle: true,
    ...TEST_S3_CREDENTIALS,
  }).storage

export default createTestStorage
