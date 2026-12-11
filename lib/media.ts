import sharp from 'sharp'
import { StoreError } from './db'

export const MAX_PHOTO_BYTES=5*1024*1024
export async function sanitizePhoto(file: File) {
  if(file.size<10 || file.size>MAX_PHOTO_BYTES)throw new StoreError(413,'Choose a photo smaller than 5 MB.')
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new StoreError(415,'Use a JPEG, PNG or WebP photo.')
  try {
    const image=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:20_000_000,failOn:'warning'})
    const meta=await image.metadata()
    const signatures:Record<string,string>={jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}
    if(!meta.format||signatures[meta.format]!==file.type||(meta.pages??1)>1)throw new StoreError(415,'Photo contents do not match a supported single image.')
    const {data,info}=await image.rotate().resize(1280,960,{fit:'inside',withoutEnlargement:true})
      .flatten({background:'#f5f4eb'}).jpeg({quality:82,mozjpeg:true}).toBuffer({resolveWithObject:true})
    return {bytes:data,width:info.width,height:info.height}
  } catch(error) {
    if(error instanceof StoreError)throw error
    throw new StoreError(422,'This photo could not be read. Try exporting it as a normal JPEG.')
  }
}

export async function readLimited(request: Request,limit:number) {
  const length=Number(request.headers.get('content-length'))
  if(length>limit)throw new StoreError(413,'This upload is too large.')
  const reader=request.body?.getReader()
  if(!reader)return new Uint8Array(0)
  const parts: Uint8Array[]=[]
  let total=0
  try {
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      total+=value.byteLength
      if(total>limit){await reader.cancel();throw new StoreError(413,'This upload is too large.')}
      parts.push(value)
    }
  } finally { reader.releaseLock() }
  const result=new Uint8Array(total)
  let offset=0
  for(const chunk of parts){result.set(chunk,offset);offset+=chunk.byteLength}
  return result
}
