import type { NextConfig } from 'next'
const config:NextConfig={
  poweredByHeader:false,
  serverExternalPackages:['pg','sharp'],
  async headers(){return [{source:'/:path*',headers:[
    {key:'X-Content-Type-Options',value:'nosniff'},
    {key:'X-Frame-Options',value:'DENY'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},
    {key:'Permissions-Policy',value:'geolocation=(), microphone=()'},
  ]}]}
}
export default config
