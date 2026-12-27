import { useState, type CSSProperties } from 'react'
import {
  ArrowLeft, ArrowRight, BedDouble, CalendarDays, Check, CheckCircle2,
  ChevronLeft, ChevronRight, Clock, Compass, Heart, Landmark, MapPin,
  Scale, SlidersHorizontal, Star, Sun, Sunset, Users, Waves, Wind, X
} from 'lucide-react'
import thalassa from './thalassa.jpg'
import kastro from './kastro.jpg'
import nema from './nema.jpg'
import dusk from './dusk.jpg'
import './styles.css'

type Props = {
  screen:string; state:string; direction:string; locale:string; theme:string
  tokens:Record<string,string>; go:(screen:string,state?:string)=>void
}
type Trip = { start:string; end:string; limit:number }
const base:Trip = {start:'2027-06-12', end:'2027-06-15', limit:200}
const nights = (trip:Trip) => (Date.parse(trip.end)-Date.parse(trip.start))/86400000
const prices = [174,135,155]

/** The street plan is an illustration. Markers, labels and hotels share one coordinate system. */
function Oia({ arabic }: {arabic:boolean}) {
  const coastline = 'M-15 31L37 39L47 80L24 110L52 147L30 165L51 194L77 190L81 217L101 223L113 255L150 242L183 250L200 238L220 249L253 229L290 240L324 223L336 194L368 176L413 182V-8H-15Z'
  const streets = [
    'M-20 149Q47 110 93 113T160 119T209 97L303 88L337 109L423 77',
    'M12 186L65 169L106 182L154 171L198 179L245 157L323 165L404 123',
    'M103 267L137 215L178 201L236 218L267 200L331 212L379 214',
    'M27 -10L67 48L110 64L148 44L227 56L263 31L308 41L349 24L421 46',
    'M58 215L96 179L84 151L93 113L110 64L95 12L109 -12',
    'M150 261L148 211L160 119L184 78L169 46L189 -11',
    'M266 262L267 201L245 157L209 97L227 56L209 -5',
    'M355 239L323 165L337 109L308 41L326 -24',
    'M355 148L346 120L390 95',
    'M23 96L67 48L21 5M80 204L131 224L106 182M170 40L134 0M155 149L218 133L228 84M186 164L178 201M289 241L281 192L305 168L277 93L250 60M290 120L332 134M271 62L360 36M129 185L124 131L143 60'
  ]
  return <svg aria-hidden="true" viewBox="0 0 390 316" preserveAspectRatio="none" className="atlas">
    <defs><clipPath id="oia"><path d={coastline}/></clipPath>
      <pattern id="houses" width="63" height="43" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
        <path fill="#e3e1cf" d="M0 1H19V16H8V10H0ZM32 3H52V12H32ZM5 22H17V34H5ZM27 18H59V36H43V29H27Z"/>
      </pattern>
    </defs>
    <rect width="390" height="316" fill="#a7dfeb"/>
    <path d={coastline} fill="none" stroke="#bdebf0" strokeWidth="40" strokeLinejoin="round"/>
    <path d={coastline} fill="none" stroke="#d5eff0" strokeWidth="15" strokeLinejoin="round"/>
    <path d={coastline} fill="#f4f2e4"/>
    <g clipPath="url(#oia)">
      <rect width="390" height="316" fill="url(#houses)"/>
      <path d="M-9 112L42 93L56 58L109 34L138 0H-9ZM254 0L264 43L308 56L362 39L378 0ZM195 173L209 151L248 143L286 176L249 204L190 188Z" fill="#bfdcbc"/>
      {streets.map((d,i)=><path key={i} d={d} stroke="#fff" strokeWidth={i>0?4:8} strokeLinejoin="round" fill="none"/>)}
      <path d={streets[0]} fill="none" stroke="#eac688" strokeWidth="3.5"/>
    </g>
    <g fontSize="11" fill="#465462" fontWeight="700" textAnchor="middle" stroke="#f9f8ef" strokeWidth="3" paintOrder="stroke" direction={arabic?'rtl':'ltr'}>
      <text x="67" y="101">{arabic?'قلعة أويا':'Oia Castle'}</text>
      <text x="165" y="65" fontSize="23">{arabic?'أويا':'Oia'}</text>
      <text x="322" y="76">{arabic?'ساحة القرية':'Town Square'}</text>
      <text x="225" y="192">{arabic?'القباب الزرقاء':'Blue Domes'}</text>
    </g>
    <path d="M239 315Q248 273 328 263T410 232" stroke="#6da7bb" strokeWidth="1.3" strokeDasharray="4 5" fill="none"/>
    <text x="58" y="274" fill="#346f81" textAnchor="middle" fontSize="12" fontStyle="italic">{arabic?'خليج أمودي':'Ammoudi Bay'}</text>
  </svg>
}

export default function App({screen,state,direction,locale,theme,go,tokens}: Props) {
  const ar=locale.startsWith('ar')
  const t=(en:string, arabic:string)=>ar?arabic:en
  const [trip,setTrip]=useState(base)
  const [draft,setDraft]=useState(base)
  const [selected,setSelected]=useState(0)
  const [focus,setFocus]=useState(0)
  const [lost,setLost]=useState<number|null>(state==='sold-out'?0:null)
  const [saved,setSaved]=useState<number[]>([])
  const [late,setLate]=useState(false)
  const search=screen.endsWith('-search')
  const details=screen.endsWith('-details')
  const confirmation=screen.endsWith('-confirmation')
  const map=direction==='map'
  const guided=direction==='guided'
  const compare=state==='compare'
  const sold=state==='sold-out'
  const filter=state==='filters'
  const move=(name:string,target='ready')=>go(direction+'-'+name,target)
  const available=prices.map((_,i)=>i).filter(i=>i!==lost&&prices[i]<=trip.limit)
  const current=available.includes(selected)?selected:available[0]
  const days=nights(trip)
  const formatter=(s:string,long=false)=>new Date(s+'T00:00:00Z').toLocaleDateString(ar?'ar-EG':'en-GB',
    {day:'numeric',month:long?'long':'short',year:long?'numeric':undefined,timeZone:'UTC'})
  const range=formatter(trip.start)+' – '+formatter(trip.end)
  const area=t('Oia, Santorini','أويا، سانتوريني')
  const stay=t('2 adults','شخصان')
  const dayRate=t(' / night',' / ليلة')
  const hotels=[
    {name:t('Thalassa House','تالاسا هاوس'), photo:thalassa, crop:'50% 64%', place:t('Caldera rim','حافة كالديرا'), rating:'4.94', detail:t('Private plunge pool','مسبح خاص'), title:t('A pool above the sea','مسبح يطل على البحر'), text:t('Start the morning on your private terrace overlooking the caldera. Take a quiet dip before breakfast arrives at your door.','ابدأ صباحك على شرفتك الخاصة المطلة على كالديرا. استمتع بالسباحة قبل وصول الإفطار إلى بابك.'), icon:Waves},
    {name:t('Kastro Suites','أجنحة كاسترو'),photo:kastro,crop:'50% 45%',place:t('Castle quarter','حي القلعة'),rating:'4.86',detail:t('Walk to the castle','قرب القلعة'),title:t('In the old town','في قلب البلدة'),text:t('Step from your courtyard into Oia’s winding lanes. The castle and cafés are a five-minute walk away.','من فنائك إلى أزقة أويا المتعرجة. تصل إلى قلعة أويا والمقاهي سيرًا في خمس دقائق.'),icon:Landmark},
    {name:t('Nema Villas','فلل نيما'),photo:nema,crop:'50% 53%',place:t('East cliffs','الجرف الشرقي'),rating:'4.91',detail:t('Quiet sun terrace','شرفة هادئة'),title:t('A little more privacy','مزيد من الخصوصية'),text:t('Watch the sun go down from your secluded terrace. The bedroom opens onto a small, shared pool.','شاهد غروب الشمس من شرفة منعزلة. تطل غرفة النوم على مسبح صغير مشترك.'),icon:Sunset}
  ]
  const hotel=hotels[selected]
  const open=(i:number)=>{ setSelected(i);move('details') }
  const edit=()=>{setDraft(trip);move('search','filters')}
  const reset=()=>{setTrip(base);setDraft(base);setSelected(0);setLost(null);setFocus(0);setSaved([]);setLate(false);move('search')}
  const score=(i:number)=><span className="score"><Star size={13} fill="currentColor"/><bdi>{hotels[i].rating}</bdi></span>
  const money=(n:number)=><bdi>€{n}</bdi>
  const photo=(i:number)=><img src={hotels[i].photo} alt="" style={{objectPosition:hotels[i].crop}}/>
  const favorite=(i:number)=><button className="favorite circle" data-id={'save-'+i} aria-label={t('Save ','حفظ ')+hotels[i].name} aria-pressed={saved.includes(i)} onClick={()=>setSaved(saved.includes(i)?saved.filter(h=>h!==i):[...saved,i])}><Heart size={20} fill={saved.includes(i)?'currentColor':'none'}/></button>
  const style={'--brand':tokens.brand,'--mist':tokens.mist,'--radius':tokens.radius,'--gap':tokens.spacing,'--ink':tokens.ink} as CSSProperties
  const wordmark=<div className="brand" dir="ltr"><Sun size={21} strokeWidth={2.2}/>Wayfare</div>
  const tripChip=<button className="trip" data-id="edit-trip" onClick={edit}><CalendarDays size={16}/><span>{range}</span><span>{money(trip.limit)} {t('max','كحد أقصى')}</span><SlidersHorizontal className="push" size={17}/></button>
  const back=(fn:()=>void)=><button className="circle back" data-id="back" onClick={fn} aria-label={t('Back','رجوع')}><ArrowLeft size={20}/></button>
  const next=<ArrowRight className="next" size={18}/>
  const sideline=(i:number)=><span className="sub"><MapPin size={14}/>{hotels[i].place}</span>
  const primary=(id:string,label:string,fn:()=>void)=><button className="cta" data-id={id} onClick={fn}>{label}{next}</button>
  const detailsLine=(i:number)=><div className="line"><strong>{hotels[i].name}</strong>{score(i)}</div>
  const total=(i:number)=><>{money(prices[i]*days)} {t('total','الإجمالي')}</>
  const matches=available.includes(focus)?focus:available[0]
  function viewSearch(){
    if(available.length===0)return <div className="inner centered">{wordmark}<Compass size={42}/><h1>{t('No stays in budget','لا توجد إقامة ضمن الميزانية')}</h1><p>{t('Try a higher nightly limit. We’ll keep your dates.','ارفع سقف الميزانية لكل ليلة. لن تتغير تواريخك.')}</p>{tripChip}</div>
    if(map)return <div className="map-start">
       <header>{wordmark}<h1>{area}</h1>{tripChip}</header>
       <div className="region" data-id="map" role="group" aria-label={t('Choose a map price','اختر سعرًا من الخريطة')}>
         <Oia arabic={ar}/>
         {available.map(i=><button aria-label={hotels[i].name+' €'+prices[i]} key={i} data-id={'pin-'+i} className={'pin pin-'+i} aria-pressed={i===current} onClick={()=>setSelected(i)}>{money(prices[i])}</button>)}
       </div>
       <div className="dock">
         <div className="carousel">
           <span>{t('Stay','الخيار')} {available.indexOf(current)+1} {t('of','من')} {available.length}</span>
           {available.length>1 && [-1,1].map(n=><button key={n} className="circle" aria-label={n<0?t('Previous stay','الإقامة السابقة'):t('Next stay','الإقامة التالية')} data-id={n<0?'previous-stay':'next-stay'} onClick={()=>setSelected(available[(available.indexOf(current)+n+available.length)%available.length])}>{n===-1?<ChevronLeft/>:<ChevronRight/>}</button>)}
         </div>
         <div className="feature">
           <button className="photo-button" data-id="property-photo" aria-label={hotels[current].name} onClick={()=>open(current)}>{photo(current)}</button>
           {favorite(current)}
         </div>
         <div aria-live="polite">{detailsLine(current)}<div className="line">{sideline(current)}<span><b>{money(prices[current])}</b>{dayRate}</span></div></div>
         {primary('open-stay',t('View stay','عرض الإقامة'),()=>open(current))}
       </div>
    </div>
    if(guided)return <div className="guided-start">
      <div className="hero"><img src={dusk} alt=""/>{wordmark}<div className="locale"><MapPin size={15}/>{area}</div><h1>{t('Oia, your way','أويا كما تحبها')}</h1></div>
      <div className="guide inner">{tripChip}
      <h2>{t('What matters most?','ما الأهم بالنسبة لك؟')}</h2>
      <div className="preferences">{hotels.map(({title,icon:Icon},i)=><button key={i} data-id={'preference-'+i} aria-pressed={focus===i} onClick={()=>setFocus(i)}><Icon size={20}/>{title}<span>{focus===i&&<Check size={14}/>}</span></button>)}</div>
      <p role="status">{focus===matches?t('We’ll find the best fit for your dates and budget.','سنختار إقامة تناسب ميزانيتك وتواريخك.'):t('That option is unavailable. We found a nearby stay in budget.','هذا الخيار غير متاح. وجدنا إقامة قريبة ضمن ميزانيتك.')}</p>
      {primary('open-stay',t('See my match','عرض اختياري'),()=>open(matches))}</div>
    </div>
    return <div className="shortlist-start inner">
      <header><div className="line">{wordmark}<span className="place"><MapPin size={13}/>{area}</span></div>
      <h1>{compare?t('Compare stays','قارن الإقامات'):t('Your shortlist','قائمتك المختارة')}</h1>
      {tripChip}</header>
      {compare?<div className="comparison">{available.map(i=><button key={i} className="col" data-id={'compare-'+i} onClick={()=>open(i)}>{photo(i)}<b>{hotels[i].name}</b>{score(i)}<span>{hotels[i].detail}</span><span>{hotels[i].place}</span><strong>{total(i)}</strong><span className="view">{t('View','عرض')}{next}</span></button>)}</div>:
      <div className="collection">{available.map((i,j)=><div className={'listing'+(j===0?' highlight':'')} key={i}>
        <button className="listing-button" data-id={j===0?'open-stay':'option-'+i} onClick={()=>open(i)}>
          {photo(i)}
          <div>{detailsLine(i)}<div className="line property">{sideline(i)}<span><b>{money(prices[i])}</b>{dayRate}</span></div></div>
        </button>
        {j===0&&favorite(i)}
      </div>)}</div>}
      <div className="foot">
       {available.length>1&&<button className="cta" data-id="compare" onClick={()=>move('search',compare?'ready':'compare')}><Scale size={19}/>{compare?t('Back to shortlist','العودة إلى القائمة'):t('Compare stays','مقارنة الإقامات')}</button>}
      </div>
    </div>
  }
  const filterValid=Number.isFinite(nights(draft))&&nights(draft)>0
  function viewFilters(){
    return <div className="inner panel">
      <div className="line">{wordmark}<button aria-label={t('Close','إغلاق')} data-id="close-filters" className="circle" onClick={()=>move('search')}><X size={20}/></button></div>
      <h1>{t('Your trip','رحلتك')}</h1>
      <p className="sub"><MapPin size={16}/>{area}<Users size={16}/>{stay}</p>
      {(['start','end'] as const).map(k=><label key={k}>{k==='start'?t('Check-in','تسجيل الوصول'):t('Check-out','تسجيل المغادرة')}<input data-id={k} type="date" value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}
      {!filterValid&&<p role="alert">{t('Check-out must follow check-in.','اختر تاريخ مغادرة بعد تاريخ الوصول.')}</p>}
      <label><span className="line">{t('Maximum per night','الحد الأقصى لكل ليلة')}<b>{money(draft.limit)}</b></span>
      <input data-id="budget" type="range" min="100" max="300" step="5" value={draft.limit} onChange={e=>setDraft({...draft,limit:Number(e.target.value)})}/></label>
      <div className="foot"><button className="cta" disabled={!filterValid} data-id="apply-trip" onClick={()=>{
         const expired=trip.start!==draft.start||trip.end!==draft.end
         if(expired)setLost(null)
         setTrip(draft);move('search')
      }}>{t('Apply changes','حفظ التغييرات')}</button></div>
    </div>
  }
  function viewDetail(){
    return <div className="detail">
      <div className="cover">{photo(selected)}{back(()=>move('search'))}{favorite(selected)}</div>
      <div className="inner">
        <div className="line"><span className="place"><MapPin size={15}/>{area}</span>{score(selected)}</div>
        <h1>{hotel.name}</h1>
        <div className="amenities"><span><BedDouble size={19}/>{t('King bed','سرير كبير')}</span><span><Wind size={19}/>{t('Air con','تكييف')}</span><span><hotel.icon size={19}/>{hotel.detail}</span></div>
        <p>{hotel.text}</p>
        <div className="line sub"><CalendarDays size={16}/>{range}<span className="push">{stay}</span></div>
        <div className="foot">
          <div className="line"><span><b>{money(prices[selected])}</b>{dayRate}</span><strong>{total(selected)}</strong></div>
          {primary('review-stay',t('Review stay','راجع الإقامة'),()=>move('checkout'))}
        </div>
      </div>
    </div>
  }
  function viewBooking(){
    return <div className="inner review">
      <div className="line">{!confirmation&&back(()=>move(sold?'search':'details'))}{wordmark}</div>
      {confirmation&&<CheckCircle2 className="success" size={48}/>}
      <h1>{confirmation?t('Stay confirmed','تم تأكيد الإقامة'):sold?t('This stay just sold out','نفدت الغرف للتو'):t('Review your stay','راجع إقامتك')}</h1>
      {sold&&<p role="alert">{hotel.name}{t(' is no longer available. We kept your dates, budget and requests.',' لم يعد متاحًا. احتفظنا بتواريخك وميزانيتك وطلباتك.')}</p>}
      {confirmation&&<p data-id="sample-confirmation">{t('Sample confirmation only. No room has been booked or paid for.','تأكيد تجريبي فقط. لم تُحجز غرفة ولم تُحصّل أي رسوم.')}</p>}
      {!sold&&<div className="summary">{photo(selected)}<div><strong>{hotel.name}</strong>{sideline(selected)}</div></div>}
      <div className="line"><span className="sub"><CalendarDays size={16}/>{range}</span><span>{stay}</span></div>
      {sold?<><div className="line"><span>{t('Maximum per night','الحد الأقصى لليلة')}</span><b>{money(trip.limit)}</b></div>
        <h2>{t('Available instead','إقامات بديلة')}</h2>
        {available.map((i,index)=><button key={i} className="summary alt" data-id={'alternative-'+index} onClick={()=>open(i)}>{photo(i)}<div><strong>{hotels[i].name}</strong><span>{total(i)}</span></div>{next}</button>)}
        {!available.length&&<p>{t('Try different dates or a higher limit.','جرّب تواريخ أخرى أو ارفع سقف الميزانية.')}</p>}
        <button className="outline" data-id="revise-trip" onClick={edit}>{t('Edit dates or budget','تعديل التواريخ أو الميزانية')}</button></>:
        <><div className="line"><span>{t('Check-in','تسجيل الوصول')}</span><b>{formatter(trip.start,true)}</b></div>
        <div className="line"><span>{t('Check-out','تسجيل المغادرة')}</span><b>{formatter(trip.end,true)}</b></div>
        <div className="line"><span>{money(prices[selected])} × {days} {t(days===1?'night':'nights','ليالٍ')}</span><b>{total(selected)}</b></div>
        {confirmation?<span className="sub"><Clock size={17}/>{late?t('Late arrival requested','طلب وصول متأخر'):t('Arrive from 3 pm','الوصول من الساعة ٣ عصرًا')}</span>:
        <label className="late"><input type="checkbox" data-id="late" checked={late} onChange={e=>setLate(e.target.checked)}/>{t('Request a late arrival','طلب وصول متأخر')}</label>}
        <div className="foot">{confirmation?primary('restart',t('Start over','البدء من جديد'),reset):
        <><small>{t('Preview only. No charges or real reservations.','تجربة فقط من دون رسوم أو حجز فعلي.')}</small>
        {primary('confirm',t('Confirm sample stay','تأكيد الإقامة التجريبية'),()=>{if(lost===null){setLost(selected);move('checkout','sold-out')}else move('confirmation')})}</>}</div></>}
    </div>
  }
  return <main className={'wayfare '+direction} lang={ar?'ar':'en'} dir={ar?'rtl':'ltr'} data-theme={theme} style={style} data-id="journey" key={screen+state}>
    {filter?viewFilters():search?viewSearch():details?viewDetail():viewBooking()}
  </main>
}
