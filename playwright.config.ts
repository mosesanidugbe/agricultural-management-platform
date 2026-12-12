import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'./tests',testMatch:'**/*.spec.ts',workers:1,fullyParallel:false,retries:0,timeout:65000,
  reporter:'list',use:{baseURL:process.env.APP_ORIGIN || 'http://127.0.0.1:3000',
    acceptDownloads:true,ignoreHTTPSErrors:process.env.PILOT_TEST_INSECURE_LOOPBACK_CERT==='1' && /^https:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.APP_ORIGIN??''),actionTimeout:9000,viewport:{width:1440,height:1050},screenshot:'only-on-failure',
    launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}},
})
