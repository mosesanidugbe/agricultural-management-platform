import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { arrangements,activityKinds,type Branding,type ReportDocument } from './contracts'

const forest=rgb(.08,.22,.17)
const muted=rgb(.30,.41,.35)
const paper=rgb(.97,.968,.94)
const accent=rgb(.90,.92,.84)
const safe=(value:string)=>value.replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7E\n]/g,' ').replace(/[ \r\t]+/g,' ').trim()

export async function renderReport(doc: ReportDocument,brand: Branding) {
  const pdf=await PDFDocument.create()
  const text=await pdf.embedFont(StandardFonts.Helvetica)
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
  const serif=await pdf.embedFont(StandardFonts.TimesRoman)
  pdf.setTitle(safe(doc.report.title))
  pdf.setAuthor(safe(brand.name)+' - private prototype')
  const width=595.28, height=841.89, margin=48, inner=width-margin*2
  let page=pdf.addPage([width,height]), y=0, n=0
  function header() {
    n++
    page.drawRectangle({x:0,y:0,width,height,color:paper})
    page.drawRectangle({x:0,y:height-118,width,height:118,color:forest})
    page.drawText(safe(brand.name).slice(0,65),{x:margin,y:height-52,font:serif,size:28,color:paper})
    page.drawText('ESTATE OPERATIONS / CUSTOMER REPORT',{x:margin,y:height-82,font:bold,size:10,color:accent})
    page.drawText('FICTIONAL DATA - PRIVATE PROTOTYPE - NOT A LAND TITLE OR PROJECTION',{x:margin,y:33,font:bold,size:8,color:muted})
    page.drawText(String(n),{x:width-margin-8,y:33,font:text,size:8,color:muted})
    y=height-150
  }
  function room(size:number) {
    if(y-size<62){page=pdf.addPage([width,height]);header()}
  }
  function para(raw:string,opts:{size?:number,strong?:boolean,title?:boolean,color?:typeof muted}={}) {
    const size=opts.size??11, font=opts.title?serif:opts.strong?bold:text
    function lines(content:string) {
      let line=''
      const out:string[]=[]
      for(const token of safe(content).split(/\s+/)) {
        const pieces=token.match(/.{1,33}/g)??['']
        for(const word of pieces) {
          const candidate=(line?line+' ':'')+word
          if(line&&font.widthOfTextAtSize(candidate,size)>inner){out.push(line);line=word}else line=candidate
        }
      }
      if(line)out.push(line)
      return out
    }
    for(const line of lines(raw)) {
      room(size+7)
      page.drawText(line,{x:margin,y,font,size,color:opts.color??forest})
      y-=size+6
    }
    y-=6
  }
  function label(value:string) {
    room(44)
    y-=8
    page.drawLine({start:{x:margin,y:y+3},end:{x:width-margin,y:y+3},thickness:1,color:accent})
    y-=17
    para(value,{strong:true,color:muted,size:10})
  }
  header()
  para(doc.report.title,{title:true,size:27})
  para(doc.customerName+'  /  '+arrangements[doc.kind],{strong:true})
  para(doc.farmName+'  /  '+doc.plotCode+'  /  '+doc.plotName+'  /  '+doc.areaHa+' ha',{color:muted})
  para('Prepared '+doc.report.generatedAt.slice(0,10)+'  |  Sample report '+doc.report.id.slice(0,8).toUpperCase(),{color:muted,size:9})
  label('CROP CYCLES')
  if(!doc.cycles.length)para('No production cycles are included in this arrangement.')
  for(const cycle of doc.cycles)para([cycle.crop,cycle.variety,cycle.stage,cycle.progress+'% logged progress',cycle.status].filter(Boolean).join('  /  '))
  label('SHARED FIELD ACTIVITY & HARVEST')
  if(!doc.activities.length)para('No shared field activity recorded for this arrangement.')
  for(const item of doc.activities) {
    para(item.date+'  /  '+activityKinds[item.kind]+'  /  '+item.title,{strong:true})
    if(item.notes)para(item.notes)
    if(item.harvestKg!==null)para('Recorded harvest: '+item.harvestKg+' kg',{color:muted})
  }
  return pdf.save()
}
