import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { arrangements,activityKinds,assessmentFieldLabels,assessmentLabel,type AssessmentField,type Branding,type ReportDocument } from './contracts'
import { farmToday,productionTimeline,timelineDate } from './production-timeline'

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
  label('CROP CYCLES / PRODUCTION TIMELINE')
  if(!doc.cycles.length)para('No production cycles are included in this arrangement.')
  const generated=new Date(doc.report.generatedAt)
  const asOf=Number.isFinite(generated.getTime())?farmToday(generated):farmToday()
  const observations=doc.observations??[]
  for(const cycle of doc.cycles) {
    const model=productionTimeline(cycle,asOf)
    para([cycle.crop,cycle.variety,model.state==='overdue'?'Overdue':cycle.status].filter(Boolean).join('  /  '),{strong:true})
    para('Actual planting: '+timelineDate(cycle.plantingDate)+'  /  Estimated harvest: '+timelineDate(cycle.targetDate),{size:10})
    if(model.percent!==null){
      para('Expected growing period elapsed'+(model.state==='completed'?' at completion':'')+': '+model.percent+'% (time, not crop maturity)',{size:10})
    }
    if(model.state==='completed'){
      para('Actual completion: '+timelineDate(cycle.completedDate)+'  /  Actual duration: '+(model.actualDays===null?'not available':model.actualDays+' days'),{size:10})
    } else if(model.expectedDays!==null&&model.elapsedDays!==null){
      para(model.elapsedDays+' days elapsed  /  '+model.expectedDays+' expected days  /  '+(model.overdueDays?model.overdueDays+' days overdue':(model.remainingDays??0)+' days remaining'),{size:10})
    } else {
      para(model.message,{color:muted,size:10})
    }
    const stage=observations.find(o=>o.cycleId===cycle.id&&o.kind==='stage')
    para(stage?'Latest shared development stage: '+stage.stageLabel+' ('+timelineDate(stage.observedOn)+').':'No verified development-stage observation in this snapshot.',{color:muted,size:10})
  }
  if(observations.length){
    label('SHARED DEVELOPMENT STAGES & FIELD ASSESSMENTS')
    para('Field assessments are qualitative observations, not sensor measurements.',{color:muted,size:10})
    for(const entry of observations){
      const cycle=doc.cycles.find(c=>c.id===entry.cycleId)
      para(timelineDate(entry.observedOn)+'  /  '+(cycle?cycle.crop+'  /  ':'')+(entry.kind==='stage'?entry.stageLabel:'Field condition assessment'),{strong:true})
      if(entry.kind==='assessment'){
        const assessment=entry.assessment
        for(const key of Object.keys(assessmentFieldLabels) as AssessmentField[]) {
          para(assessmentFieldLabels[key]+': '+assessmentLabel(key,assessment[key]),{size:10})
        }
        if(assessment.recommendedActions)para('Recommended actions: '+assessment.recommendedActions,{size:10})
      }
      if(entry.notes)para(entry.notes,{size:10})
      if(entry.photoId)para('Supporting photograph available in the portal.',{color:muted,size:9})
    }
  }
  label('SHARED FIELD ACTIVITY & HARVEST')
  if(!doc.activities.length)para('No shared field activity recorded for this arrangement.')
  for(const item of doc.activities) {
    para(item.date+'  /  '+activityKinds[item.kind]+'  /  '+item.title,{strong:true})
    if(item.notes)para(item.notes)
    if(item.harvestKg!==null)para('Recorded harvest: '+item.harvestKg+' kg',{color:muted})
  }
  return pdf.save()
}
