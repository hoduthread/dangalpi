import { feedbackEnabled } from './feedbackConfig'
import {
  type LucideIcon,
  ArrowLeftRight,
  ArrowUp,
  BetweenHorizontalStart,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronsDownUp,
  CircleCheck,
  Cloud,
  Columns2,
  Ellipsis,
  Eraser,
  EyeOff,
  FolderOpen,
  FileText,
  Grid2X2,
  Hand,
  HardDrive,
  Highlighter,
  History,
  ImagePlus,
  ChartColumn,
  Copy,
  Download,
  Keyboard,
  Layers,
  Lightbulb,
  LockKeyholeOpen,
  Maximize,
  MessageSquareText,
  Monitor,
  PanelRightOpen,
  PanelsTopLeft,
  PenLine,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  Rows3,
  Ruler,
  Scan,
  ScanLine,
  ScanText,
  Settings,
  SlidersHorizontal,
  SquareCheck,
  Star,
  StickyNote,
  Target,
  Text,
  Timer,
} from 'lucide-react'

export type HelpEntry = {
  name: string
  path: string[]
  icon: LucideIcon
  details: string[]
  aliases?: string
}
export type HelpTopic = {
  title: string
  icon: LucideIcon
  examples: string[]
  entries: HelpEntry[]
}

// The labels and instructions use the same translation keys as the controls.
// Aliases include informal names and labels from previous versions.
export const topics: HelpTopic[] = [
  {
    title: '도안 시작하기',
    icon: FolderOpen,
    examples: ['도안 추가', '내 사이즈', '내 도안'],
    entries: [
      {
        name: '도안 추가',
        path: ['상단 메뉴'],
        icon: Plus,
        details: [
          '상단 ＋에서 PDF 열기, 사진 열기, 글 도안 입력 중 하나를 고르세요. 사진 여러 장을 고르면 순서를 정해 도안 하나로 열 수 있어요.',
          'PDF가 안 보이면 Safari나 Chrome에서 단갈피를 열고 파일을 선택하세요.',
        ],
        aliases: 'pdf jpg png 불러오기 업로드 여러장 스캔',
      },
      {
        name: 'PDF 묶기',
        path: ['도안 추가', 'PDF 열기'],
        icon: FileText,
        details: [
          '본문과 별지 PDF를 함께 선택하고 화살표로 순서를 정하세요. 한 작품 안에서 쪽을 넘기며 참고 자료를 연결할 수 있어요.',
        ],
        aliases: 'pdf 합치기 여러 파일 부록',
      },
      {
        name: '사진 열기',
        path: ['도안 추가'],
        icon: ImagePlus,
        details: [
          '화살표로 순서를 바꾸고 사진을 눌러 회전하거나 잘라 보세요.',
          'JPG와 PNG 사진만 함께 묶을 수 있어요.',
        ],
      },
      {
        name: '글 도안 입력',
        path: ['도안 추가'],
        icon: Text,
        details: [
          '부위별로 코잡기, 구간, 증감 규칙을 문장으로 나눠 적어 주세요. 인식하지 못한 문장은 직접 확인 목록에 남습니다.',
        ],
      },
      {
        name: '단수 카운터',
        path: ['작업 패널'],
        icon: Hand,
        details: [
          '구간 없이 바로 단을 셀 수 있어요. 손 도구로 읽을 줄을 누르고, 다시 누르면 표시가 사라져요. 줄 표시는 단수와 따로 움직여요.',
        ],
        aliases: '한줄 손가락',
      },
      {
        name: '내 도안',
        path: ['상단 메뉴'],
        icon: FolderOpen,
        details: [
          '내 도안에서 표지를 눌러 이어 뜨세요. 새 폴더를 만들고 선택 → 폴더 이동으로 여러 도안을 한꺼번에 정리할 수 있어요. 표지를 폴더로 끌어 놓아도 돼요. 터치 화면에서는 표지를 길게 누른 뒤 끌어 보세요. 폴더를 삭제하면 도안은 미분류로 이동해요. 사진은 햇빛 아이콘으로 대비를 높일 수 있습니다.',
          '도안 표지를 우클릭하면 열기, 이름 변경, 폴더 이동, 사본 생성과 삭제 메뉴가 나와요.',
        ],
        aliases: '폴더 이동 드래그',
      },
      {
        name: '즐겨찾기',
        path: ['내 도안'],
        icon: Star,
        details: [
          '내 도안에서 별을 누르면 최근 작업순 목록 위에 표시돼요. 표지 아래에서 뜨는 중, 잠시 보류, 완성을 고를 수 있어요. 작품 상태를 바꿔도 단수와 작업 기록은 그대로예요.',
        ],
        aliases: '상태 완성 별표',
      },
      {
        name: '도안 관리',
        path: ['상단 메뉴'],
        icon: ChevronDown,
        details: [
          '상단 도안 이름을 누르면 이름을 바꾸거나 작품 정보에 실, 바늘, 사이즈와 게이지를 기록할 수 있어요.',
        ],
        aliases: '작품 정보 이름 변경',
      },
      {
        name: '내 사이즈',
        path: ['도안 이름'],
        icon: Text,
        details: [
          'PDF를 열 때 사이즈를 고르거나 상단 도안 이름 → 내 사이즈에서 변경하세요. 강조된 숫자는 원문과 대조해 주세요.',
        ],
        aliases: '사이즈 선택 강조 하이라이트',
      },
      {
        name: '사이즈 표',
        path: ['내 사이즈', 'PDF에서 내 사이즈 강조'],
        icon: Columns2,
        details: [
          'PDF에서 내 사이즈를 고르면 본문의 숫자와 표에서 해당하는 열을 강조해요. 표의 사이즈 순서와 숫자 위치를 확인할 수 있을 때만 표시돼요.',
        ],
        aliases: '사이즈별 열 단춧구멍 표 강조',
      },
      {
        name: '사진 스캔 보정',
        path: ['도안 상단'],
        icon: ScanLine,
        details: [
          '사진을 연 뒤 햇빛 왼쪽의 스캔 버튼을 눌러요. 네 모서리를 맞추고 밝기와 선명도를 조절하세요. 원본으로 → 적용을 누르면 이 쪽의 보정을 지울 수 있어요.',
        ],
        aliases: '스캐너 대비 기울기 보정 사진 편집',
      },
    ],
  },
  {
    title: '화면과 이동',
    icon: Maximize,
    examples: ['확대', '집중 모드', '전체화면'],
    entries: [
      {
        name: '페이지 미리보기',
        path: ['도안 상단'],
        icon: ChevronDown,
        details: [
          '도안 위의 쪽 번호를 누르면 미리보기가 열려요. 원하는 쪽을 누르거나 양옆 화살표로 이동하세요.',
        ],
        aliases: '쪽 선택 페이지 이동 다음쪽 이전쪽',
      },
      {
        name: '이동',
        path: ['도구 모음'],
        icon: Hand,
        details: [
          '손 도구로 도안을 끌어 옮기세요. 두 손가락이나 ＋와 −로 확대·축소하고, 확대율을 누르면 너비에 맞춰져요.',
          'PDF는 2,400%까지 확대할 수 있어요. 화면을 잠시 멈추면 보이는 부분을 다시 그려요.',
        ],
        aliases: '손바닥 축소 너비에 맞추기 줌 확대율',
      },
      {
        name: '집중 모드',
        path: ['도안 상단'],
        icon: Rows3,
        details: [
          '읽을 줄을 누르거나 구간을 지정한 뒤 1줄, 3줄, 5줄 또는 전체를 선택하세요. 원문 보기로 돌아가면 이전 확대율이 유지돼요.',
        ],
        aliases: '원문 보기',
      },
      {
        name: '전체화면',
        path: ['도안 상단'],
        icon: Maximize,
        details: [
          '전체화면 버튼을 누르면 브라우저 탭과 주소창은 그대로 두고 도안을 창 너비로 넓혀요. 단갈피 화면은 전체화면 종료 또는 Esc로 되돌려요. Windows에서는 F11로 브라우저 전체화면을 켜고 끌 수 있어요.',
          '도안 오른쪽 위에서 전체화면을 누르세요. 아래에서 단을 완료하거나 되돌릴 수 있어요.',
        ],
        aliases: 'F11 풀스크린',
      },
      {
        name: '현재 단으로 이동',
        path: ['작업 패널'],
        icon: Target,
        details: ['구간 이름 옆의 표적을 누르면 다른 쪽을 보고 있어도 지금 뜨는 단으로 돌아와요.'],
        aliases: '위치 돌아가기',
      },
      {
        name: '화면 켜짐 유지',
        path: ['상단 메뉴'],
        icon: Lightbulb,
        details: [
          '전구를 누르면 도안을 보는 동안 화면이 꺼지지 않게 요청해요. 노란색이면 작동 중이에요. 다른 탭에서 돌아오면 다시 요청합니다.',
        ],
        aliases: '전구 화면 꺼짐 방지',
      },
      {
        name: '도안 잠금',
        path: ['상단 메뉴'],
        icon: LockKeyholeOpen,
        details: [
          '자물쇠를 누르면 확대, 이동, 필기와 편집이 잠겨요. 단 완료와 되돌리기는 그대로 사용할 수 있어요. 자물쇠를 다시 누르면 잠금이 풀립니다.',
        ],
        aliases: '자물쇠 잠금 해제 터치',
      },
      {
        name: '좌우 바꾸기',
        path: ['상단 메뉴'],
        icon: ArrowLeftRight,
        details: ['도안과 작업 패널이 나란히 보일 때 누르면 두 패널의 위치가 바뀌어요.'],
        aliases: '왼쪽 오른쪽 배치 패널',
      },
    ],
  },
  {
    title: '책갈피와 필기',
    icon: Highlighter,
    examples: ['형광펜', '붙임 메모', '지우개'],
    entries: [
      {
        name: '책갈피',
        path: ['도구 모음'],
        icon: BookmarkPlus,
        details: [
          '손 도구로 도안을 드래그하고 두 손가락으로 확대하세요. 책갈피 도구를 선택하고 읽던 줄을 누르면 초록줄이 생깁니다. 책갈피 도구를 다시 선택하면 다른 줄로 옮기거나 지울 수 있어요.',
        ],
        aliases: '초록줄 초록색 녹색선 북마크',
      },
      {
        name: '책갈피와 참고 자료',
        path: ['도안 상단'],
        icon: BookmarkCheck,
        details: [
          '책갈피 도구에서 ＋ 추가를 누르면 기존 위치를 남긴 채 새 책갈피를 놓을 수 있어요. 도안 상단의 책갈피 아이콘에서 이름을 바꾸거나 저장한 위치로 이동하세요.',
        ],
        aliases: '북마크',
      },
      {
        name: '코 마커',
        path: ['도구 모음'],
        icon: Columns2,
        details: ['멈춘 코를 눌러 세로로 표시하세요. 코 마커를 다시 누르면 세로선이 사라져요.'],
        aliases: '세로줄 세로선',
      },
      {
        name: '붙임 메모',
        path: ['도구 모음'],
        icon: StickyNote,
        details: [
          '메모를 붙일 곳을 누르세요.',
          '메모를 누르면 이동 손잡이와 오른쪽 위 접기(−) 버튼이 나타나요. 오른쪽 아래를 끌면 크기가 바뀌어요. 편집 중이 아닌 메모는 두 번 눌러도 접혀요. 연결선을 켜고 도안을 누르면 그 자리에 연결돼요.',
          '접힌 메모도 끌어서 옮길 수 있어요. 길게 누르거나 우클릭하면 접힌 채로 배경색을 바꿀 수 있어요.',
        ],
        aliases: '포스트잇 스티커 접기 접었다 펼치기 투명',
      },
      {
        name: '붙임 메모 모두 숨기기',
        path: ['도구 모음'],
        icon: EyeOff,
        details: [
          '편집 도구는 메모 옆에, 휴대폰에서는 도안 아래쪽에 나타나요. 완료를 누르거나 도안의 다른 곳을 누르면 편집이 끝나요. 도구 모음의 눈 아이콘으로 메모를 모두 숨기거나 다시 볼 수 있어요.',
        ],
        aliases: '포스트잇 눈 아이콘 숨김',
      },
      {
        name: '형광펜',
        path: ['도구 모음'],
        icon: Highlighter,
        details: [
          '형광펜은 시작한 줄을 따라 좌우로 긋습니다. 짧게 누르면 한 곳만 칠해져요. −와 ＋로 높이를 조절하고 숫자를 누르면 1줄로 돌아갑니다.',
        ],
        aliases: '하이라이트 밑줄 마커',
      },
      {
        name: '펜',
        path: ['도구 모음'],
        icon: PenLine,
        details: [
          '원하는 굵기와 색을 고르고 도안 위에 그리세요. 굽은 화살표로 필기를 취소하거나 다시 실행해요.',
        ],
        aliases: '필기 취소 다시 실행',
      },
      {
        name: '체크',
        path: ['도구 모음'],
        icon: CircleCheck,
        details: [
          '체크는 다시 누르면 지워져요. 코 마커로 멈춘 코를, 작업 관리의 참고 고정으로 범례를 표시하세요.',
        ],
        aliases: '체크 표시',
      },
      {
        name: '체크박스',
        path: ['도안에 표시하기'],
        icon: SquareCheck,
        details: [
          '도안을 우클릭하거나 손 도구로 길게 누르면 그 자리에 책갈피, 붙임 메모, 체크박스를 추가할 수 있어요. 손 도구로 체크박스를 누르면 체크하거나 해제해요.',
        ],
        aliases: '우클릭 오른쪽 버튼 길게 누르기',
      },
      {
        name: '지우개',
        path: ['도구 모음'],
        icon: Eraser,
        details: ['굵기를 고르고 필기 위를 문지르세요. 초록줄은 책갈피 도구에서 ‘지우기’로 지워요.'],
        aliases: '초록줄 지우기 삭제 굵기',
      },
      {
        name: '참고 고정',
        path: ['작업 관리'],
        icon: PanelsTopLeft,
        details: [
          '작업 관리에서 참고 고정을 누르고 범례나 약어 표를 드래그하세요. 도안과 나란히 볼 수 있어요.',
        ],
        aliases: '참고 자료',
      },
      {
        name: '참고 창',
        path: ['도안 상단'],
        icon: PanelRightOpen,
        details: [
          '참고 영역은 여러 개 저장할 수 있어요. 참고 창의 제목을 눌러 바꾸고, 닫아도 목록에 남아요.',
        ],
        aliases: '범례',
      },
    ],
  },
  {
    title: '구간과 반복',
    icon: Repeat2,
    examples: ['구간 지정', '한 단으로 묶기', '차트 ↑'],
    entries: [
      {
        name: '구간 지정',
        path: ['작업 패널'],
        icon: Scan,
        details: [
          '구간 지정을 누르고 도안에서 읽을 범위를 드래그하세요. 진행 방식을 고른 뒤 뜨기 시작을 누르면 단 완료에 맞춰 표시가 움직여요.',
          '글 도안은 ‘한 줄씩 ↓’, 기호 도안은 ‘차트 ↑’를 고르세요. 차트는 숫자 칸을 빼고 격자만 선택한 뒤 차트 단수를 입력하세요. ‘영역 고정’은 같은 곳을 보며 단수만 세고, ‘길이 도달’은 직접 길이를 잰 뒤 구간을 종료해요.',
        ],
        aliases: '구간 추가 영역 고정 한 줄씩',
      },
      {
        name: '반복 횟수',
        path: ['구간 지정'],
        icon: Repeat2,
        details: ['첫 번째도 횟수에 포함해요. 두 단을 9번 뜨려면 9회로 설정하고 총 18단인지 확인하세요.'],
        aliases: '구간 반복 몇 번',
      },
      {
        name: '한 단으로 묶기',
        path: ['구간 지정', '한 줄씩 ↓'],
        icon: ChevronsDownUp,
        details: [
          '줄 사이의 합치기로 여러 줄을 한 단으로 묶으세요. 나누기를 누르면 다시 나뉘어요. 4줄 중 가운데 두 줄을 묶으면 총 3단이에요.',
        ],
        aliases: '두줄 줄바꿈 여러줄 합치기 나누기',
      },
      {
        name: '단별 원문 지정',
        path: ['구간 지정', '한 줄씩 ↓'],
        icon: ScanText,
        details: [
          '같은 지시를 여러 단에서 읽을 때 써요. 예를 들어 1단과 5단을 선택하고 원문의 같은 지시문을 한 번 누르세요. 모든 단을 지정하고 선택 적용을 누르세요.',
        ],
        aliases: '단 연결 같은줄 여러단',
      },
      {
        name: '부분 반복',
        path: ['구간 지정'],
        icon: Repeat2,
        details: [
          '반복할 첫 단과 끝 단을 차례로 누르고 첫 번째를 포함한 총 횟수를 정해 적용하세요. 다른 구간도 같은 방법으로 추가할 수 있어요.',
          '부분 반복을 정하면 전체 반복을 대신해요.',
        ],
        aliases: '구간 반복 구간내',
      },
      {
        name: '차트 ↑',
        path: ['구간 지정'],
        icon: ArrowUp,
        details: ['구간 수정에서 차트 ↑를 고르고 네 모서리를 격자에 맞추면 강조선도 기울기를 따라가요.'],
        aliases: '기호 도안 네 모서리 맞춤',
      },
      {
        name: '차트 단수',
        path: ['구간 수정', '차트 ↑'],
        icon: ScanLine,
        details: [
          '격자 간격이 일정하면 추정 단수가 표시돼요. 숫자를 확인하고 적용을 누르거나 직접 입력하세요.',
        ],
        aliases: '단수 인식 추정 격자',
      },
      {
        name: '격자 따라가기',
        path: ['구간 수정', '차트 ↑'],
        icon: ArrowUp,
        details: [
          '단수를 맞춘 뒤 시작 칸과 방향을 선택하세요. 갈림길에서는 이어 뜰 칸을 직접 고르세요.',
          '격자가 끊긴 곳은 건너뛰지 않아요. 잘못 인식한 단은 직접 범위 지정으로 양끝을 눌러 주세요.',
        ],
        aliases: '계단 W자 분리 소매 갈림길 시작 칸',
      },
      {
        name: '무늬 함께 보기',
        path: ['구간 수정'],
        icon: Layers,
        details: [
          '구간에서 무늬 추가를 누르고 각 무늬의 단수와 시작 위치를 정하세요. 단을 올리거나 되돌리면 모두 함께 움직여요. 참고 자료를 연결한 무늬는 이름을 누르면 지금 뜰 줄이 보여요.',
          '차트도 보려면 작업 관리 → 참고 고정으로 한 무늬의 격자만 저장하세요. 아래에서 위로 읽어요.',
        ],
        aliases: '무늬 추적 무늬 반복 주기 동시에 차트 무늬 추가',
      },
      {
        name: '모든 차트',
        path: ['무늬 함께 보기'],
        icon: Grid2X2,
        details: ['두 개 이상 연결한 뒤 모든 차트를 누르면 각각의 현재 단을 동시에 볼 수 있어요.'],
        aliases: '여러 무늬 동시 진행',
      },
      {
        name: '가로 무늬 반복',
        path: ['구간 지정', '차트 ↑'],
        icon: ArrowLeftRight,
        details: [
          '차트는 첫 단의 면에 따라 방향이 바뀌어요. 가로 무늬 반복을 켜면 초록 테두리는 지금 뜰 무늬, 진한 칸은 다음 코예요. 한 무늬만 그려진 도안은 ‘반복할 한 무늬만’을 선택하세요. 가로 카운트를 마친 뒤 단 완료를 눌러 다음 단으로 이동하세요.',
        ],
        aliases: '차트 가로 카운트 방향 반전',
      },
      {
        name: '길이 도달',
        path: ['구간 지정'],
        icon: Ruler,
        details: [
          '뜨개 도구 → 게이지 계산기에서 작품의 게이지를 저장하세요. 길이 도달 구간에 10cm당 단수를 직접 적어도 돼요. 밑단부터 30cm가 목표이고 이미 12cm를 떴다면 시작 길이에 12를 적으세요. 남은 18cm를 기준으로 계산해요.',
        ],
        aliases: 'cm 센티',
      },
      {
        name: '참고 창에도 단별 원문 지정',
        icon: FileText,
        path: ['단별 원문 지정'],
        details: [
          '글 한 줄을 여러 단에 쓰거나 같은 단에 두 곳의 설명이 필요할 때 참고 창의 원문도 지정할 수 있어요.',
        ],
      },
      {
        name: '마지막 반복 단수',
        icon: RotateCcw,
        path: ['단별 원문 지정', '반복 횟수'],
        details: ['단별 원문을 지정한 뒤 마지막 반복을 어디까지 뜰지 정하세요.'],
      },
      {
        name: '네 모서리 맞춤',
        icon: Grid2X2,
        path: ['구간 지정', '차트 ↑'],
        details: ['차트 격자에 맞춰 네 모서리를 각각 움직이면 기울어진 차트도 단에 맞춰 표시돼요.'],
      },
      {
        name: '방향 반전',
        icon: ArrowLeftRight,
        path: ['구간 지정', '차트 ↑'],
        details: [
          '첫 단의 면이나 원통뜨기를 고르세요. 반대 방향으로 읽는 차트라면 화살표를 바꿀 수 있어요.',
        ],
      },
      {
        name: '영역 고정',
        icon: Scan,
        path: ['구간 지정'],
        details: ['같은 설명을 보면서 단수만 세고 싶을 때 사용하세요.'],
      },
      {
        name: '수동 이동',
        icon: Hand,
        path: ['구간 수정', '고급 설정'],
        details: ['단수와 읽는 줄을 따로 옮깁니다. 종료는 직접 해주세요.'],
      },
      {
        name: '구간 수정',
        path: ['작업 패널'],
        icon: SlidersHorizontal,
        details: [
          '구간을 편집하면서 도안을 확대하거나 다른 쪽을 볼 수 있어요. 대상 모양의 구간 위치 버튼을 누르면 편집 중인 구간으로 돌아옵니다. 좁은 화면에서는 편집 패널을 접어도 입력한 내용이 유지돼요.',
        ],
        aliases: '접기 편집 구간으로 이동',
      },
    ],
  },
  {
    title: '작업 관리',
    icon: Ellipsis,
    examples: ['단 완료', '단별 작업', '카운터'],
    entries: [
      {
        name: '단 완료',
        path: ['작업 패널'],
        icon: Check,
        details: [
          '한 단을 다 뜨면 완료를 누르세요. 실수로 넘겼다면 왼쪽의 굽은 화살표로 한 단 되돌리고, 현재 단 숫자를 누르면 직접 수정할 수 있어요.',
        ],
        aliases: '한 단 되돌리기 단수 수정 현재 단 설정 푸르시오',
      },
      {
        name: '단 이동',
        path: ['단 완료'],
        icon: Keyboard,
        details: [
          '기본 설정에서는 Space를 누르면 완료할 단과 그 단을 다 떴을 때의 예상 코 수가 표시됩니다. 바늘에 걸린 코 수와 비교하고 8초 안에 Space를 한 번 더 누르면 완료됩니다. Esc로 취소하거나 Backspace로 한 단 되돌리세요. 필기는 Ctrl + Z / Y를 사용하세요.',
        ],
        aliases: '단축키 키보드 스페이스바',
      },
      {
        name: '작업 관리',
        path: ['작업 패널'],
        icon: Ellipsis,
        details: [
          '구간이나 부위 목록, 메모, 단별 작업, 카운터는 작업 관리에서 열 수 있어요. 첫 구간은 구간 지정으로 만들고, 다음부터는 작업 패널의 ＋ 구간 추가를 누르세요. 완료 구간을 펼치고 이름을 누르면 진행 위치를 바꾸지 않고 원문을 볼 수 있어요.',
        ],
        aliases: '메모 편집 완료 구간',
      },
      {
        name: '구간 복제',
        path: ['작업 관리', '구간 목록'],
        icon: Copy,
        details: [
          '구간 목록에서 겹친 종이 모양을 누르면 설정을 복사해 새 구간을 만들 수 있어요. 진행한 단수는 0부터 시작해요.',
        ],
      },
      {
        name: '단별 작업',
        path: ['작업 관리'],
        icon: SlidersHorizontal,
        details: [
          '작업 관리 → 단별 작업에서 늘림과 줄임을 미리 정하세요. 1단부터 4단마다 2코씩 늘리면 1, 5, 9, 13단에 표시돼요.',
          '코 증감은 양쪽을 합한 값입니다. 줄임은 음수로 입력하고, 횟수를 비우면 구간 끝까지 반복합니다.',
        ],
        aliases: '코 수가 달라져요 코늘림 코줄임 증감',
      },
      {
        name: '부위별 코 수',
        path: ['작업 관리', '단별 작업', '단별 작업 설정'],
        icon: Layers,
        details: [
          '앞판, 소매 등 부위마다 시작 코 수를 넣고 각 증감 작업에서 부위를 고르세요. 현재 코 수와 이번 단을 뜬 뒤의 코 수가 함께 보여요.',
        ],
        aliases: '래글런 레글런 코늘림 코줄임 분리',
      },
      {
        name: '한 단 안의 반복',
        path: ['작업 관리', '단별 작업', '단별 작업 설정'],
        icon: Repeat2,
        details: [
          '예를 들어 단춧구멍을 한 단에 4번 만들면 반복에 4를 넣고 하나씩 만들 때마다 ＋를 누르세요. 다음 작업 단에는 0부터 다시 세요.',
        ],
        aliases: '단추구멍 반복 횟수 카운터',
      },
      {
        name: '독립 카운터',
        path: ['작업 관리', '카운터'],
        icon: Plus,
        details: [
          '작업 관리의 카운터 탭에서 ＋를 누르고 이름과 단위(단·코·회)를 정하세요. ＋와 −로 따로 세고, 이름이나 숫자를 누르면 수정하거나 초기화할 수 있어요. 작업 화면에는 하나만 표시하거나 모두 숨길 수 있어요. 단을 되돌리거나 작업 로그를 복원해도 이 숫자는 유지됩니다.',
        ],
        aliases: '별개 단수 보조 카운터',
      },
    ],
  },
  {
    title: '작업 로그',
    icon: History,
    examples: ['작업 타이머', '달력', '뜨개 결산'],
    entries: [
      {
        name: '작업 로그',
        path: ['상단 메뉴'],
        icon: History,
        details: [
          '작업 로그를 열어 뜨는 중인 작품의 시간, 단수와 메모를 확인하세요.',
          '단수 변경과 되돌림은 자동으로 기록돼요. 글을 덧붙이거나 날짜별 기록을 복사할 수 있어요. 기록을 눌러 그때의 진행 상태로 돌아가도 필기와 메모는 유지됩니다.',
        ],
        aliases: '시점 복원 이력 히스토리 복사',
      },
      {
        name: '작업 타이머',
        path: ['상단 메뉴'],
        icon: Play,
        details: [
          '상단의 초록색 Ⅱ를 누르면 그때까지의 시간을 기록하고 멈춰요. 자동·수동 모두 ▶를 누르거나 한 단을 완료하면 이어서 재요. 자동 추정 중에 수동 타이머를 새로 시작하려면 시간을 눌러 작업 로그에서 수동 시작을 선택하세요.',
          '수동 타이머는 다른 앱을 보거나 화면을 잠가도 계속 흐르고 탭을 닫거나 다른 도안을 열면 멈춰요. 작업 로그에서 종료하면 다음 단을 완료할 때부터 다시 자동으로 추정해요.',
        ],
        aliases: '일시정지 시작 재개 종료 시간 수동',
      },
      {
        name: '자동 추정',
        path: ['작업 타이머'],
        icon: Timer,
        details: [
          '도안을 연 뒤 첫 단이나 자동 타이머가 멈춘 동안 뜬 단을 완료하면, 이 도안에서 최근에 뜬 최대 5단의 시간 중 중앙값으로 한 단을 추정해요. 이미 잰 시간은 빼고 더해요. 처음엔 30분, 이후엔 뜨는 속도에 따라 15분~2시간 뒤에 자동으로 멈춰요.',
          '자동 추정 중에 단을 되돌리면 직전 단 완료부터 다시 한 단을 완료할 때까지의 시간은 작업 시간에만 더해요. 한 단 뜨는 속도를 계산할 때는 제외해요.',
        ],
        aliases: '타이머 푸르시오 평균 시간 추정 시간',
      },
      {
        name: '기록 남기기',
        path: ['작업 로그'],
        icon: Plus,
        details: [
          '작업 사진은 기록 남기기에서 추가하세요. 사진 탭에서 작품별로 모아 보고 달력에서 날짜별로 확인할 수 있어요.',
          '작업 사진도 내 Google 계정의 저장 공간을 사용해요.',
        ],
        aliases: '작업 사진',
      },
      {
        name: '달력',
        path: ['작업 로그'],
        icon: CalendarDays,
        details: [
          '달력에서는 이 브라우저에 저장된 작품의 단수와 작업 시간을 월별로 볼 수 있어요. 날짜를 누르면 그날의 메모가 보이고, 작품을 누르면 상세 기록이 펼쳐져요.',
        ],
        aliases: '캘린더',
      },
      {
        name: '뜨개 결산',
        path: ['작업 로그'],
        icon: ChartColumn,
        details: [
          '작업 로그에서 기간과 작품을 고르고 카드에 넣을 항목, 글꼴과 배경을 정하세요. 완성된 이미지는 복사하거나 저장할 수 있어요.',
          '작품별에서 한 작품을 고르고 첫 코를 잡은 날(CO)과 완성일(FO)을 확인하세요. 하루 한 코에서 진한 코는 작업한 날, 옅은 코는 쉰 날이에요.',
          '작업 로그 → 뜨개 결산에서 ‘계절별’을 골라 보세요. 겨울에는 12월부터 다음 해 2월까지 뜬 단수를 한눈에 볼 수 있어요.',
          '사진은 이 창에서만 써요. 작업 기록이나 Drive에 저장하지 않아요.',
        ],
        aliases:
          '카드 사진 저장 이미지 복사 붙여넣기 일간 주간 월간 계절 연간 작품별 CO FO 첫 코 완성일 쉰 날',
      },
    ],
  },
  {
    title: '뜨개 도구',
    icon: Ruler,
    examples: ['기호 사전', '게이지 계산기'],
    entries: [
      {
        name: '기호 사전',
        path: ['도구 모음'],
        icon: BookOpen,
        details: ['도구 모음에서 책 아이콘을 눌러 M1L과 M1R의 차이를 그림으로 비교해 보세요.'],
        aliases: '영문 약어 뜨개 기호',
      },
      {
        name: '내 뜨개도구함',
        path: ['뜨개 도구'],
        icon: BriefcaseBusiness,
        details: [
          '실과 바늘 등록 · 사용한 작품 보기',
          '도구함은 이 브라우저에 저장돼요. 다른 기기에서는 백업 파일이나 도구함 동기화를 이용하세요.',
        ],
        aliases: '바늘 브랜드 실 조립식',
      },
      {
        name: '게이지 계산기',
        path: ['뜨개 도구'],
        icon: Ruler,
        details: ['게이지로 필요한 코 수와 단수 계산'],
        aliases: '스와치',
      },
      {
        name: '코 늘림·줄임 계산기',
        path: ['뜨개 도구'],
        icon: BetweenHorizontalStart,
        details: ['한 단에 고르게 늘리거나 줄일 위치 계산'],
        aliases: '코늘림 코줄임',
      },
      {
        name: '단위 변환기',
        path: ['뜨개 도구'],
        icon: ArrowLeftRight,
        details: ['cm ↔ in · m ↔ yd · g ↔ oz · g ↔ lb'],
        aliases: '인치 야드 그램',
      },
    ],
  },
  {
    title: '설정 및 백업',
    icon: Settings,
    examples: ['화면 글꼴', '백업 및 복원', '자동 동기화'],
    entries: [
      {
        name: '화면 설정',
        path: ['설정 및 백업'],
        icon: Monitor,
        details: [
          '설정 및 백업에서 언어와 화면 글꼴을 고르세요. 도안 속 글자는 바뀌지 않아요.',
          '설정 및 백업 → 화면 설정에서 화면 글꼴과 단 완료 확인 방식을 바꿀 수 있어요. 도안과 작업 패널이 나란히 보이면 작업 패널 위치도 고를 수 있어요. 이 설정은 같은 브라우저의 모든 도안에 적용됩니다. PDF와 사진 속 글자는 그대로예요.',
        ],
        aliases: '폰트 언어 확인 팝업',
      },
      {
        name: '이용 통계 보내기',
        path: ['설정 및 백업', '화면 설정', '개인정보 처리 안내', '방문 통계'],
        icon: ChartColumn,
        details: [
          'GoatCounter로 방문 수, 탭이 보인 시간 구간, 기능 사용 횟수를 집계해요. 도안 내용은 보내지 않아요.',
          '이 브라우저에서 통계를 보내지 않으려면 체크를 해제하세요. 작업 타이머와 결산은 계속 사용할 수 있어요.',
        ],
        aliases: '개인정보 방문 통계 수집 해제 추적 GoatCounter',
      },
      {
        name: '기기에 저장됨',
        path: ['상단 메뉴'],
        icon: CircleCheck,
        details: [
          '상단의 저장 표시를 눌러 이 기기와 Drive의 상태를 확인하세요. 다른 기기로 옮기기 전에는 Drive 저장됨을 확인하세요.',
        ],
        aliases: 'Drive 저장됨 저장 상태',
      },
      {
        name: '백업 및 복원',
        path: ['설정 및 백업'],
        icon: HardDrive,
        details: [
          '단갈피를 쓰던 브라우저의 데이터를 지우기 전에 현재 도안 백업으로 파일을 받으세요. 백업 불러오기는 사본으로 복원해요.',
        ],
        aliases: '백업 불러오기 파일 저장 복구',
      },
      {
        name: '도구함 백업',
        path: ['설정 및 백업', '백업 및 복원'],
        icon: Download,
        details: [
          '실과 바늘, 실 사진, 구매 정보를 .kit.zip으로 저장해요. 도안은 따로 백업해 주세요.',
          '기존 항목은 유지하고 달라진 내용은 사본으로 추가해요.',
        ],
      },
      {
        name: '자동 동기화',
        path: ['설정 및 백업'],
        icon: Cloud,
        details: [
          '도안은 이 브라우저에 자동 저장돼요. 설정 및 백업 → 백업 및 복원에서 파일을 내려받거나 자동 동기화에서 Google Drive를 연결하세요. 도안 자동 저장과 화면 설정 동기화는 따로 켤 수 있어요. 다른 기기에서는 같은 폴더에 연결한 뒤 내 도안에서 이어서 뜨기를 누르세요. 오프라인 사용은 첫 접속 후 저장이 끝나야 가능합니다.',
          '도안별 자동 저장, 화면 설정, 도구함 동기화는 처음에는 꺼져 있어요. 같은 폴더에 다시 연결하면 이전 선택이 적용돼요.',
        ],
        aliases: '구글 드라이브 로그인 Google Drive 이어서 뜨기',
      },
      {
        name: '도구함 동기화',
        path: ['설정 및 백업', '자동 동기화'],
        icon: Cloud,
        details: [
          '실·바늘과 구매 정보를 합치고 삭제도 반영해요. 실 사진은 Drive 용량을 사용해요. 동시에 다르게 수정하면 두 항목을 남겨요.',
        ],
      },
      {
        name: feedbackEnabled ? '소식과 의견' : '업데이트 소식',
        path: ['상단 메뉴'],
        icon: MessageSquareText,
        details: [
          feedbackEnabled
            ? '상단 말풍선에서 새 기능을 확인하세요. 의견 보내기에서 불편한 점이나 원하는 기능을 알려주세요.'
            : '상단 말풍선에서 단갈피의 새 기능을 확인하세요.',
        ],
        aliases: feedbackEnabled ? '의견 보내기 업데이트 피드백' : '업데이트',
      },
    ],
  },
]
