import { useState, useEffect } from 'react'
import { tr } from './i18n'
import { readSizeLabels } from './render'
import { validSize, splitLabels } from './patternSize'
import { Modal, type Base } from './ui'
import './patternSize.css'

export function PatternSizeDialog({ b, edit, close }: Pick<Base, 'b' | 'edit'> & { close: () => void }) {
  const saved = b.sizeChoice
  const [text, setText] = useState(saved?.labels.join(' ') ?? '')
  const [index, pick] = useState(saved?.index ?? -1)
  const [reading, check] = useState(!saved)
  const [manual, toggle] = useState(false)
  useEffect(() => {
    if (saved) return
    const controller = new AbortController()
    readSizeLabels(b.id, controller.signal)
      .catch(() => undefined)
      .then((found) => {
        if (controller.signal.aborted) return
        check(false)
        if (found) setText(found.join(' '))
        else toggle(true)
      })
    return () => controller.abort()
  }, [b.id, saved])
  const labels = splitLabels(text)
  const ok = validSize({ labels, index: 0 })
  return (
    <Modal title={tr('내 사이즈')} close={close}>
      <p>{tr('원문의 순서가 맞는지 확인한 뒤 이 도안에서 뜰 사이즈를 고르세요.')}</p>
      {reading ? (
        <p role="status">{tr('사이즈를 찾는 중…')}</p>
      ) : (
        <>
          {manual && (
            <label>
              {tr('도안에 적힌 순서대로 공백으로 구분해 주세요.')}
              <input
                value={text}
                maxLength={600}
                placeholder="XS S M L XL"
                onChange={(e) => {
                  setText(e.target.value)
                  pick(-1)
                }}
              />
            </label>
          )}
          {ok && (
            <div className="patternSizes">
              {labels.map((s, i) => (
                <button key={s} aria-pressed={i === index} onClick={() => pick(i)}>
                  <b>{s}</b>
                  <small>
                    {i + 1} / {labels.length}
                  </small>
                </button>
              ))}
            </div>
          )}
          {!manual && (
            <button className="link" onClick={() => toggle(true)}>
              {tr('사이즈 목록 수정')}
            </button>
          )}
          {manual && !ok && <small>{tr('중복 없이 2~40개를 입력하세요.')}</small>}
          <p className="info">
            {tr('개수가 맞는 숫자 묶음에서 내 값을 강조해요. 저장한 구간은 바뀌지 않아요.')}
          </p>
        </>
      )}
      <footer>
        {saved && (
          <button
            className="link"
            onClick={() => {
              edit((v) => delete v.sizeChoice)
              close()
            }}
          >
            {tr('선택 해제')}
          </button>
        )}
        <button onClick={close}>{tr('취소')}</button>
        <button
          className="primary"
          disabled={!validSize({ labels, index })}
          onClick={() => {
            edit((v) => (v.sizeChoice = { labels, index }))
            close()
          }}
        >
          {tr('저장')}
        </button>
      </footer>
    </Modal>
  )
}
