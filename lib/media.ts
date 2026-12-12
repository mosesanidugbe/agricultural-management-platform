import sharp from 'sharp'
import { StoreError } from './db'

import { MAX_PHOTO_BYTES, PHOTO_SIZE_ERROR, PHOTO_TYPES } from './upload-limits'
export async function sanitizePhoto(file: File) {
  if(file.size>MAX_PHOTO_BYTES)throw new StoreError(413,PHOTO_SIZE_ERROR)
  if(file.size<10)throw new StoreError(422,'This photo could not be read.')
  if(!PHOTO_TYPES.some(type=>type===file.type))throw new StoreError(415,'Use a JPEG, PNG or WebP photo.')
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

export async function readLimited(request: Request,limit:number,message='This request is too large.') {
  const length=Number(request.headers.get('content-length'))
  if(length>limit)throw new StoreError(413,message)
  const reader=request.body?.getReader()
  if(!reader)return new Uint8Array(0)
  const parts: Uint8Array[]=[]
  let total=0
  try {
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      total+=value.byteLength
      if(total>limit){await reader.cancel();throw new StoreError(413,message)}
      parts.push(value)
    }
  } finally { reader.releaseLock() }
  const result=new Uint8Array(total)
  let offset=0
  for(const chunk of parts){result.set(chunk,offset);offset+=chunk.byteLength}
  return result
}
