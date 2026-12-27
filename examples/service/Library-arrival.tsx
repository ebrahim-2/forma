import { ChevronLeft, ChevronRight } from 'lucide-react'

type Props = {
  t: (english: string, arabic: string) => string
  start: number
  update: (n: number) => void
  time: (offset: number) => string
  maxStart: number
}

export function ArrivalStepper({ t, start, update, time, maxStart }: Props) {
  return (
    <div className="arrows" dir="ltr" data-id="arrival-stepper" data-component="arrival">
      <button
        className="icon"
        type="button"
        disabled={start === 0}
        aria-label={t('15 minutes earlier', 'قبل ١٥ دقيقة')}
        onClick={() => update(start - 15)}
        data-id="earlier"
      >
        <ChevronLeft />
      </button>
      <strong data-id="arrival">{time(start)}</strong>
      <button
        className="icon"
        type="button"
        disabled={start === maxStart}
        aria-label={t('15 minutes later', 'بعد ١٥ دقيقة')}
        onClick={() => update(start + 15)}
        data-id="later"
      >
        <ChevronRight />
      </button>
    </div>
  )
}
