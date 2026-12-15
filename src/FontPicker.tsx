import { Check } from 'lucide-react'
import { useState } from 'react'
import { fonts, fontStyle, getFont, type AppFont } from './fonts'
import { Modal } from './ui'

const groups = [...new Set(fonts.map((f) => f.group))]
const sample = '12단 · 48코'

export function FontPicker({
  current,
  choose,
  close,
}: {
  current: AppFont
  choose: (font: AppFont) => void
  close: () => void
}) {
  const [group, setGroup] = useState(getFont(current).group)
  const [preview, setPreview] = useState('')
  return (
    <Modal title="화면 글꼴" close={close} wide>
      <div className="fontPicker">
        <input
          type="text"
          aria-label="글꼴 미리보기 문구"
          placeholder="미리 볼 문구를 입력하세요"
          maxLength={40}
          value={preview}
          onChange={(e) => setPreview(e.target.value)}
        />
        <div className="fontTabs" role="group" aria-label="글꼴 종류">
          {groups.map((name) => (
            <button key={name} aria-pressed={name === group} onClick={() => setGroup(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className="fontGrid">
          {fonts
            .filter((f) => f.group === group)
            .map((f) => (
              <button
                key={f.id}
                aria-label={f.label}
                aria-pressed={current === f.id}
                onClick={() => choose(f.id)}
              >
                <span className="spread">
                  {f.label}
                  {current === f.id && <Check size={16} />}
                </span>
                <span style={fontStyle(f.id)}>{preview.trim() || sample}</span>
              </button>
            ))}
        </div>
        <div className="spread">
          <a href="./font-credits.txt" target="_blank" rel="noopener">
            글꼴 출처와 사용 조건
          </a>
          <button className="link" onClick={() => choose('pretendard')}>
            기본 글꼴로
          </button>
        </div>
      </div>
    </Modal>
  )
}
