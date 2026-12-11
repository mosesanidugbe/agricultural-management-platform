import { randomBytes,scrypt,timingSafeEqual } from 'node:crypto'
const derive=(password:string,salt:Buffer)=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,(error,key)=>error?reject(error):resolve(key)))
export async function hashPassword(password:string) {
  const salt=randomBytes(16)
  return 'scrypt:'+salt.toString('hex')+':'+(await derive(password,salt)).toString('hex')
}
export const dummyPasswordHash='scrypt:9092cc88ba16806093ebb9d80e999ac6:'+'ff'.repeat(64)
export async function verifyPassword(password:string,hash:string) {
  const parts=hash.split(':')
  if(parts.length!==3||parts[0]!=='scrypt'||!/^[a-f\d]{32}$/.test(parts[1])||!/^[a-f\d]{128}$/.test(parts[2]))return false
  return timingSafeEqual(await derive(password,Buffer.from(parts[1],'hex')),Buffer.from(parts[2],'hex'))
}
