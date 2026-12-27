import Motion from './motion/Motion'
import './post.css'

export default function Postcard({ state, go, locale }) {
  const sent = state === 'sent'
  const done = state === 'keepsake'
  const ar = locale === 'ar'
  return (
    <main>
      <header>
        <b>{ar ? 'بريد ورقي' : 'Paper Post'}</b>
        <span>{ar ? 'بطاقة تجريبية' : 'Sample postcard'}</span>
      </header>
      <Motion className="scene" active={sent || done} />
      <section aria-live="polite" data-id={state}>
        <p className="route">{ar ? 'عدن ← مسقط' : 'Aden → Muscat'}</p>
        <h1>{sent ? (ar ? 'تم إرسال النموذج' : 'Sample sent') : ar ? 'شمس المساء' : 'Evening sun'}</h1>
        <p>
          {sent
            ? ar
              ? 'هذه معاينة محلية. لم نرسل أي رسالة.'
              : 'This was a local preview. No message left your device.'
            : ar
              ? 'ليلى، وجدت المكان الذي أخبرتني عنه. البحر هنا بلون السماء تماماً.'
              : 'Layla, I found the beach you told me about. The water is the exact color of the sky.'}
        </p>
      </section>
      {sent && (
        <button data-id="view" onClick={() => go('postcard', 'keepsake')}>
          {ar ? 'عرض البطاقة النهائية' : 'View finished card'}
          <span aria-hidden="true">{ar ? '←' : '→'}</span>
        </button>
      )}
      {done ? (
        <footer>{ar ? 'طابع بريدي · مسقط' : 'Postmarked in Muscat'}</footer>
      ) : (
        <button
          className={sent ? 'replay' : ''}
          data-id="toggle"
          onClick={() => go('postcard', sent ? 'draft' : 'sent')}
        >
          {sent ? (ar ? 'عرض من جديد' : 'Replay postcard') : ar ? 'إرسال النموذج' : 'Send sample'}
          <span aria-hidden="true">{sent ? '↺' : ar ? '←' : '→'}</span>
        </button>
      )}
    </main>
  )
}
