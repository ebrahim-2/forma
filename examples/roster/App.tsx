import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Coffee, Keyboard, Moon, Store, Sun, Sunrise, Undo2, Users, X } from 'lucide-react'
import './styles.css'

type View = {screen:string;state:string;locale:string;theme:string;tokens:Record<string,string>;go:(id:string,state?:string)=>void}
type Shift = 0|1|2|3|4
type Board = Shift[][]
const people=[
  ['Maya Chen','مايا تشين','MC',0],['Leo Brooks','ليو بروكس','LB',1],['Noor Ali','نور علي','NA',2],['Sam Rivera','سام ريفيرا','SR',1],
  ['Eva Morales','إيفا موراليس','EM',2],['Otis Reed','أوتيس ريد','OR',0],['Ivy Park','آيفي بارك','IP',1],
] as const
// One shift per person per day. Code 4 is protected leave.
const template:Board=[
  [1,1,0,1,1,0,1],[1,2,1,1,0,2,0],[2,0,2,4,2,1,2],[3,3,0,3,3,0,3],
  [0,2,3,2,2,3,0],[0,1,1,0,3,3,1],[2,0,3,3,0,1,3]
]
type Week={history:Board[];published?:Board}
const makeWeek=(offset:number):Week=>({history:[template.map(row=>row.map((_,d)=>row[(d+offset+7)%7]))]})
const durations=[0,8,6,8,0]
const hours=(row:Shift[])=>row.reduce<number>((sum,i)=>sum+durations[i],0)
const times=['','06:00 – 14:00','10:00 – 16:00','14:00 – 22:00','']
const icons=[Coffee,Sunrise,Sun,Moon,Coffee]

export default function App({screen,state,theme,locale,tokens,go}: View){
  const ar=locale.startsWith('ar')
  const t=(en:string,arabic:string)=>ar?arabic:en
  const name=(i:number)=>people[i][ar?1:0]
  const role=(i:number)=>[t('Shift lead','مشرف'),t('Barista','باريستا'),t('Service','خدمة')][people[i][3]]
  const label=[t('Off','إجازة'),t('Open','افتتاح'),t('Mid','منتصف'),t('Close','إغلاق'),t('Leave','غياب')]
  const weekdays=Array.from({length:7},(_,i)=>t(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i],['الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد'][i]))
  const [offset,setOffset]=useState(0)
  const [weeks,setWeeks]=useState<Record<number,Week>>(()=>{
    const initial=makeWeek(0)
    if(state==='changed'||screen==='week-review'){
      const edited=template.map(r=>r.slice());edited[0][1]=2
      initial.history.push(edited)
      if(state==='published')initial.published=edited
    }
    return {0:initial}
  })
  const [cursor,setCursor]=useState([0,1])
  const [row,col]=cursor
  const [pending,setPending]=useState<Shift>(1)
  const [filter,setFilter]=useState('all')
  const grid=useRef<HTMLDivElement>(null)
  const panel=useRef<HTMLDialogElement>(null)
  const restore=useRef<HTMLElement|null>(null)
  const help=state==='keys'
  const editing=screen==='week-edit'
  const review=screen==='week-review'
  const modal=help||editing||review
  const week=weeks[offset]
  const values=week.history.at(-1)!
  const published=values===week.published
  const first=week.history[0]
  const visible=people.map((_,i)=>i).filter(i=>filter==='all'||String(people[i][3])===filter)
  const total=visible.reduce((sum,i)=>sum+hours(values[i]),0)
  const allHours=values.reduce((sum,r)=>sum+hours(r),0)
  const delta=values.flatMap((r,i)=>r.flatMap((v,j)=>v===first[i][j]?[]:[{i,j,before:first[i][j],after:v}]))
  const within=11+offset*7
  const range=within+' – '+(within+6)+t(' January 2027',' يناير ٢٠٢٧')
  const stamp=(d:number)=>weekdays[d]+' '+(within+d)
  const replaceWeek=(item:Week)=>setWeeks({...weeks,[offset]:item})
  const home=(w=week)=>go('week-grid',w.history.length>1?'changed':'ready')
  const cell=(r:number,d:number)=>grid.current?.querySelector<HTMLButtonElement>('[data-id="shift-'+r+'-'+d+'"]')
  const focus=(r:number,d:number)=>{
    if(!visible.includes(r)||d<0||d>6)return
    setCursor([r,d])
    cell(r,d)?.focus()
  }
  function switchWeek(n:number){
    if(!weeks[n])setWeeks({...weeks,[n]:makeWeek(n)})
    setOffset(n)
    home(weeks[n]??makeWeek(n))
  }
  function assign(value:Shift){
    if(values[row][col]===4||values[row][col]===value){if(modal)home();return}
    const next=values.map(r=>r.slice())
    next[row][col]=value
    const history=published?[values,next]:[...week.history,next]
    const updated={...week,history}
    replaceWeek(updated)
    home(updated)
  }
  function undo(){
    if(week.history.length<2||published)return
    const updated={...week,history:week.history.slice(0,-1)}
    replaceWeek(updated)
    home(updated)
  }
  function activate(i:number,j:number){
    if(values[i][j]===4)return
    setCursor([i,j]);setPending(values[i][j]);go('week-edit')
  }
  function key(e:KeyboardEvent<HTMLButtonElement>,i:number,j:number){
    const k=e.key
    if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();undo();return}
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(k==='ArrowLeft'||k==='ArrowRight')focus(i,j+(k==='ArrowRight'?1:-1)*(ar?-1:1))
    else if(k==='ArrowUp'||k==='ArrowDown')focus(visible[visible.indexOf(i)+(k==='ArrowUp'?-1:1)],j)
    else if(k==='Home'||k==='End')focus(i,k==='Home'?0:6)
    else if((/^[0123]$/.test(k)||k==='Backspace'||k==='Delete')&&values[i][j]!==4)assign((Number(k)||0) as Shift)
    else if(k==='?')go('week-grid','keys')
    else return
    e.preventDefault()
  }
  useEffect(()=>{
    if(modal){
      restore.current=document.activeElement as HTMLElement
      panel.current?.showModal()
      return ()=>{panel.current?.close();restore.current?.focus()}
    }
  },[modal])
  function publish(){
    replaceWeek({history:[values],published:values})
    go('week-review','published')
  }
  const changes=t(delta.length===1?'1 change':delta.length+' changes',delta.length+' تعديلات')
  const badge=(v:number)=>{const Icon=icons[v];return <span className={'badge type-'+v}><Icon size={14}/>{label[v]}</span>}
  const style={'--accent':tokens.accent,'--ink':tokens.ink,'--canvas':tokens.canvas,'--radius':tokens.radius,'--row':tokens.row} as CSSProperties
  return <main className="roster" style={style} data-theme={theme} data-id="workspace" lang={ar?'ar':'en'} dir={ar?'rtl':'ltr'}>
    <header className="mast">
      <strong dir="ltr"><span className="mark"><i/><i/><i/></span>Roster</strong>
      <span className="location"><Store size={16}/>{t('Juniper Café','مقهى العرعر')}</span>
      <button className="shortcut" data-id="shortcuts" onClick={()=>go('week-grid','keys')}><Keyboard size={18}/><span>{t('Shortcuts','الاختصارات')}</span></button>
    </header>
    <section className="workspace">
      <div className="title">
        <h1>{t('Team schedule','جدول الفريق')}</h1>
        <span className={'status '+(published?'live':'')} role="status">{published?t('Published','منشور'):delta.length?changes:t('Draft','مسودة')}</span>
        <button data-id="undo" className="undo" disabled={week.history.length===1||published} onClick={undo} aria-label={t('Undo shift change','تراجع عن التغيير')}><Undo2 size={16}/><span>{t('Undo','تراجع')}</span></button>
        <button data-id="review" className="primary" onClick={()=>go('week-review','ready')}>{t('Review week','مراجعة الأسبوع')}<ArrowRight size={16}/></button>
      </div>
      <div className="tools">
        <div className="date">
          <button data-id="previous" disabled={offset===-1} aria-label={t('Previous week','الأسبوع السابق')} onClick={()=>switchWeek(offset-1)}><ChevronLeft size={17}/></button>
          <strong>{range}</strong>
          <button data-id="next" disabled={offset===1} aria-label={t('Next week','الأسبوع التالي')} onClick={()=>switchWeek(offset+1)}><ChevronRight size={17}/></button>
        </div>
        {offset!==0&&<button className="this-week" data-id="current" onClick={()=>switchWeek(0)}>{t('This week','هذا الأسبوع')}</button>}
        <div className="totals"><span><Users size={15}/>{visible.length} {t('people','أشخاص')}</span><span><Clock3 size={15}/>{total} {t('hours','ساعة')}</span></div>
        <select value={filter} data-id="role-filter" aria-label={t('Team role','دور الفريق')} onChange={e=>{
          const f=e.target.value
          setFilter(f);setCursor([f==='all'?row:people.findIndex(p=>String(p[3])===f),col])
        }}>
          <option value="all">{t('All roles','كل الأدوار')}</option>
          {[0,1,2].map(i=><option key={i} value={i}>{role(i)}</option>)}
        </select>
      </div>
      <div className="gridwrap" ref={grid} data-id="schedule">
        <table aria-label={t('Weekly shifts','مناوبات الأسبوع')}>
          <thead><tr><th scope="col">{t('Team member','عضو الفريق')}</th>
            {weekdays.map((day,j)=><th scope="col" key={j} className={offset===0&&j===1?'today':''}>{day} <b>{within+j}</b></th>)}
            <th scope="col">{t('Hours','ساعات')}</th></tr></thead>
          <tbody>{visible.map(i=><tr key={i}>
            <th scope="row"><div className="member"><span className={'avatar id-'+i} dir="ltr">{people[i][2]}</span><span>{name(i)}<small>{role(i)}</small></span></div></th>
            {values[i].map((v,j)=>{
              const active=i===row&&j===col
              const changed=v!==first[i][j]
              return <td key={j}><button data-id={'shift-'+i+'-'+j} data-shift={v} tabIndex={active?0:-1}
                className={'shift type-'+v+(active?' selected':'')+(changed?' modified':'')}
                aria-label={[name(i),stamp(j),label[v],times[v]].join(' ')}
                aria-disabled={v===4} onFocus={()=>setCursor([i,j])} onClick={()=>activate(i,j)} onKeyDown={e=>key(e,i,j)}>
                {v===0?<span className="off">–</span>:<>{badge(v)}{times[v]&&<span className="hours" dir="ltr">{times[v]}</span>}</>}
              </button></td>
            })}
            <td className="total">{hours(values[i])}h</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('On shift','العاملون')}</th>{weekdays.map((_,j)=>{
            const count=visible.filter(i=>durations[values[i][j]]>0).length
            return <td key={j}><b>{count}</b><span className="meter"><i style={{width:(count/visible.length*100)+'%'}}/></span></td>
          })}<td className="total">{total}h</td></tr></tfoot>
        </table>
      </div>
      <div className="hint"><span><Keyboard size={16}/>{t('Arrow keys to move','تنقل بالأسهم')}</span><span><kbd>Enter</kbd> {t('Edit','تعديل')}</span>
      {[1,2,3,0].map(i=><span key={i}><kbd>{i}</kbd> {label[i]}</span>)}</div>
    </section>

    {modal&&<dialog ref={panel} data-id="dialog" aria-labelledby="dialog-title" onCancel={event=>{event.preventDefault();home()}}>
      <div className="panel-head"><h2 id="dialog-title">{help?t('Keyboard shortcuts','اختصارات لوحة المفاتيح'):editing?t('Edit shift','تعديل المناوبة'):state==='published'?t('Schedule published','تم نشر الجدول'):t('Weekly review','مراجعة الأسبوع')}</h2>
      <button className="close" data-id="close" aria-label={t('Close','إغلاق')} onClick={()=>home()}><X size={19}/></button></div>
      {help?<div className="keys"><p>{t('Select a schedule cell first. Changes stay in this preview.','حدد خانة أولًا. تبقى التغييرات داخل هذه التجربة.')}</p>
       {[[t('Move between shifts','التنقل بين المناوبات'),'← ↑ ↓ →'],[t('Edit shift','تعديل مناوبة'),'Enter'],[t('Open, mid or close','افتتاح أو منتصف أو إغلاق'),'1 2 3'],[t('Clear a shift','إلغاء مناوبة'),'0'],[t('Undo a change','التراجع عن تعديل'),'⌘ Z / Ctrl Z'],[t('Close dialog','إغلاق النافذة'),'Esc']].map(([desc,k])=><div key={k}><span>{desc}</span><kbd dir="ltr">{k}</kbd></div>)}
      </div>:editing?<><p>{name(row)} · {stamp(col)} {t('January','يناير')}</p>
        <div className="choices">{([1,2,3,0] as Shift[]).map(v=>
          <button key={v} aria-pressed={pending===v} data-id={'option-'+v} onClick={()=>setPending(v)}>
            {badge(v)}<span dir="ltr">{times[v]}</span>{pending===v&&<Check size={17}/>}
          </button>)}</div>
        <div className="actions"><button data-id="cancel" onClick={()=>home()}>{t('Cancel','إلغاء')}</button>
        <button className="primary" data-id="save" onClick={()=>assign(pending)}>{t('Save shift','حفظ المناوبة')}</button></div></>:
        <><p>{range}</p>
        <div className="summary"><Users size={17}/>{people.length} {t('people','أشخاص')}<Clock3 size={17}/>{allHours} {t('hours','ساعة')}</div>
        {state==='published'||published?<div className="done" data-id="receipt"><CircleCheck size={22}/>{t('Sample only. Nobody was notified.','للتجربة فقط. لم نرسل أي إشعارات.')}</div>:<>
         <h3>{changes}</h3>
         {delta.map(({i,j,before,after})=><div key={i*7+j} className="diff"><b>{name(i)}</b> {stamp(j)} <span>{label[before]} <ArrowRight size={15}/> {label[after]}</span></div>)}
         <p>{t('Publish in this preview only. No messages will be sent.','النشر في هذه التجربة فقط. لن نرسل أي رسائل.')}</p>
        </>}
        <div className="actions"><button data-id="return" onClick={()=>home()}>{t('Back to schedule','العودة إلى الجدول')}</button>
        {state!=='published'&&!published&&<button data-id="publish" className="primary" onClick={publish}>{t('Publish sample','نشر تجريبي')}</button>}</div></>}
    </dialog>}
  </main>
}
