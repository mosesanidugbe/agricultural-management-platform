import type {Metadata} from 'next'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/newsreader'
import './globals.css'
import './motion.css'
import type { ReactNode } from 'react'
export const metadata:Metadata={title:'Estate workspace · Private prototype',description:'An unofficial agricultural operations demonstration using fictional data.',robots:{index:false,follow:false}}
export default function Layout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
