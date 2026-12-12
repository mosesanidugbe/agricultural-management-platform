import { MAX_PHOTO_BYTES, PHOTO_SIZE_ERROR, PHOTO_TYPES } from './upload-limits'

export async function preparePhoto(file: File) {
  if (!PHOTO_TYPES.some(type=>type===file.type)) throw new Error('Choose a JPEG, PNG or WebP. For HEIC photos, export a JPEG first.')
  if (file.size <= MAX_PHOTO_BYTES) return file
  if (file.size > 24 * 1024 * 1024) throw new Error(PHOTO_SIZE_ERROR)

  const url=URL.createObjectURL(file)
  const canvas=document.createElement('canvas')
  try {
    const image=new Image()
    image.src=url
    await image.decode()
    // Do not allocate a full-size canvas for a phone image.
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight))
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    const ctx=canvas.getContext('2d',{alpha:false})
    if (!ctx) throw new Error(PHOTO_SIZE_ERROR)
    ctx.fillStyle='#f5f4eb'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const jpeg=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.84))
    if (!jpeg || jpeg.type!=='image/jpeg' || jpeg.size>MAX_PHOTO_BYTES) throw new Error(PHOTO_SIZE_ERROR)
    return new File([jpeg],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'})
  } catch {
    throw new Error(PHOTO_SIZE_ERROR)
  } finally {
    canvas.width=0; canvas.height=0
    URL.revokeObjectURL(url)
  }
}
