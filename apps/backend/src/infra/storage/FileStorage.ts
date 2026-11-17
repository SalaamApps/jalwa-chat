export type FileStorage = {
  // A URL the device uploads the file to with PUT, valid for a few minutes
  createUploadUrl: (key: string, options: { contentType: string; sizeBytes: number }) => Promise<string>
  // A URL that downloads the file, valid for a few minutes
  createDownloadUrl: (key: string, options: { fileName: string; contentType: string }) => Promise<string>
  // The size of the stored file, or null if nothing is stored at the key
  findObjectSize: (key: string) => Promise<number | null>
  deleteObject: (key: string) => Promise<void>
}
