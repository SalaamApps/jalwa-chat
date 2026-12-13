import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  NotFound,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import type { FileStorage } from './FileStorage.ts'

export const SIGNED_URL_LIFETIME_SECONDS = 5 * 60 // 5 mins
// Calls to storage can run inside a database transaction, so one that hangs must fail rather than hold its connection
const STORAGE_CONNECTION_TIMEOUT_MS = 5 * 1000 // 5 secs
// The backend only checks and removes files, which are small requests. The SDK tries three times.
const STORAGE_REQUEST_TIMEOUT_MS = 5 * 1000 // 5 secs

type CreateS3Storage = {
  endpoint?: string
  publicEndpoint?: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

const isNotFound = (error: unknown): boolean =>
  error instanceof NotFound || (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404)

/**
 * Stores files in any S3-compatible service. Signed URLs use the public endpoint, so a device can reach them when the
 * backend reaches storage by an internal address.
 */
const createS3Storage = ({
  endpoint,
  publicEndpoint,
  region,
  bucket,
  accessKeyId,
  secretAccessKey,
  forcePathStyle,
}: CreateS3Storage) => {
  const credentials = { accessKeyId, secretAccessKey }
  // Newer SDKs add a checksum of the empty body to signed URLs unless asked not to, which breaks uploads to them
  const checksums = {
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  } as const
  const client = new S3Client({
    endpoint,
    region,
    credentials,
    forcePathStyle,
    ...checksums,
    requestHandler: {
      connectionTimeout: STORAGE_CONNECTION_TIMEOUT_MS,
      requestTimeout: STORAGE_REQUEST_TIMEOUT_MS,
      throwOnRequestTimeout: true,
    },
  })
  const signingClient = new S3Client({
    endpoint: publicEndpoint ?? endpoint,
    region,
    credentials,
    forcePathStyle,
    ...checksums,
  })

  const storage: FileStorage = {
    createUploadUrl: (key, { contentType, sizeBytes }) =>
      getSignedUrl(
        signingClient,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: sizeBytes }),
        // Signing the type means an upload must send the type it declared
        { expiresIn: SIGNED_URL_LIFETIME_SECONDS, signableHeaders: new Set(['content-type']) },
      ),

    createDownloadUrl: (key, { fileName, contentType }) =>
      getSignedUrl(
        signingClient,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          ResponseContentType: contentType,
        }),
        { expiresIn: SIGNED_URL_LIFETIME_SECONDS },
      ),

    findObjectSize: async (key) => {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
        return head.ContentLength ?? 0
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },

    deleteObject: async (key) => {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },
  }

  // For local development. A real bucket's CORS rule is set where it is hosted (docs/self-hosting/web-app.md).
  const ensureBucket = async ({ webOrigin }: { webOrigin?: string } = {}) => {
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }))
    } catch (error) {
      if (!isNotFound(error)) throw error
      await client.send(new CreateBucketCommand({ Bucket: bucket }))
      console.log(`[STORAGE] Created bucket ${bucket}`)
    }

    // The web app uploads straight to storage from the browser, with the content type the URL was signed for
    if (!webOrigin) return
    await client.send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: {
          CORSRules: [
            { AllowedOrigins: [webOrigin], AllowedMethods: ['PUT', 'GET'], AllowedHeaders: ['content-type'] },
          ],
        },
      }),
    )
  }

  return { storage, ensureBucket }
}

export default createS3Storage
