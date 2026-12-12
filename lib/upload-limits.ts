// The default Vercel function envelope is 4.5 MB, including multipart fields.
// 4 MiB + 64 KiB = 4,259,840 bytes, below that limit even in decimal units.
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024
export const MAX_PHOTO_REQUEST_BYTES = MAX_PHOTO_BYTES + 64 * 1024
export const PHOTO_TYPES = ['image/jpeg','image/png','image/webp'] as const
export const PHOTO_SIZE_ERROR = 'Choose a photo no larger than 4 MB or export a smaller JPEG.'
