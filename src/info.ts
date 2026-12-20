import { privacySignal, setStatsEnabled, statsEnabled, subscribeStats } from './visits'
import { language, tr } from './i18n.ts'

// Brackets mark the existing link or emphasis element. Keep destinations in HTML.
const copy: Record<string, Record<Exclude<ReturnType<typeof language>, 'ko'>, string>> = {
  open: {
    en: 'Open Dangalpi',
    ja: 'Dangalpi を開く',
    'zh-Hans': '打开 Dangalpi',
    es: 'Abrir Dangalpi',
  },
  about: {
    en: 'A free knitting pattern reader for following one row at a time',
    ja: '一段ずつ読み進められる無料の編み図ビューア',
    'zh-Hans': '逐行跟读的免费编织图解阅读器',
    es: 'Un lector gratuito de patrones para tejer vuelta a vuelta',
  },
  intro: {
    en: 'Dangalpi highlights the line you’re knitting and tracks rows and stitches. Open a PDF, photo or written pattern, repeat sections, take notes and track your time.',
    ja: 'Dangalpi は編んでいる行をハイライトし、段数と目数を記録するウェブアプリです。PDF、写真、文章のパターンを開き、区間の繰り返し、メモ、作業時間の記録ができます。',
    'zh-Hans':
      'Dangalpi 是一款网页应用，可高亮当前编织行，记录行数与针数。支持 PDF、照片和文字图解，可重复区段、做笔记和记录编织时间。',
    es: 'Dangalpi resalta la línea que estás tejiendo y cuenta vueltas y puntos. Abre un PDF, una foto o un patrón escrito, repite secciones, toma notas y registra el tiempo.',
  },
  local: {
    en: 'No sign-in required',
    ja: 'ログインなしで使う',
    'zh-Hans': '无需登录',
    es: 'Sin iniciar sesión',
  },
  localInfo: {
    en: 'Start without an account or subscription. Patterns stay in this browser. Download a backup to open it on another device.',
    ja: '登録や定期購入は不要です。パターンはこのブラウザに保存されます。バックアップをダウンロードして別の端末で開けます。',
    'zh-Hans': '无需注册或订阅。图解保存在此浏览器中。可下载备份并在其他设备上打开。',
    es: 'Empieza sin registrarte ni suscribirte. Tus patrones se guardan en este navegador. Puedes descargar una copia y abrirla en otro dispositivo.',
  },
  optional: {
    en: 'Optional Google Drive sync',
    ja: '任意の Google Drive 連携',
    'zh-Hans': '可选的 Google Drive 同步',
    es: 'Sincronización opcional con Google Drive',
  },
  driveIntro: {
    en: 'To continue on another device, connect Google under Settings & backup → Auto-sync. Check the account, then save or open selected patterns and progress in a folder Dangalpi creates in Drive. Autosave for each pattern and display sync are optional. All knitting tools are free with or without Drive.',
    ja: '別の端末で続きを編むには、設定・バックアップから自動同期を開き、Google に接続してください。アカウントを確認し、Dangalpi が Drive に作成したフォルダでパターンと進捗を保存・復元できます。作品ごとの自動保存と表示設定の同期は任意です。連携しなくてもすべての編み物機能を無料で使えます。',
    'zh-Hans':
      '如需在其他设备上继续，请在设置与备份的自动同步选项中连接 Google。确认账号后，可在 Dangalpi 创建的 Drive 文件夹中保存或打开选定的图解和进度。各图解的自动保存和显示设置同步均可选。无需连接也可免费使用全部编织功能。',
    es: 'Para continuar en otro dispositivo, conecta Google desde Ajustes y copias → Sincronizar. Comprueba la cuenta y guarda o abre los patrones y el progreso que elijas en la carpeta que Dangalpi crea en Drive. El guardado automático por patrón y la sincronización de pantalla son opcionales. Todas las herramientas de tejido son gratuitas incluso sin Drive.',
  },
  date: {
    en: 'Effective 16 December 2026',
    ja: '2026年12月16日適用',
    'zh-Hans': '2026年12月16日生效',
    es: 'En vigor desde el 16 de diciembre de 2026',
  },
  workPhotos: {
    en: 'Progress photos are compressed locally and stored in this browser. File backups include these photos. Saving to Drive or enabling autosave uploads them as separate files to your Drive. Removing a photo from a log may leave it in backups, local revisions and Drive. Deleting a photo file from Drive prevents restoring backups that reference it.',
    ja: '作業写真は端末で圧縮し、ブラウザとバックアップに保存します。Driveに手動または自動保存する場合は、写真も別ファイルで送信します。記録から削除しても既存のバックアップ、履歴、Driveに残る場合があります。Driveで写真を削除すると、その写真を参照するバックアップは復元できません。',
    'zh-Hans':
      '进度照片在设备上压缩并保存在浏览器和文件备份中。手动或自动保存到 Drive 时，照片将作为单独文件上传至您的 Drive。从记录移除照片后，备份、历史版本和 Drive 中可能仍有副本。删除 Drive 照片文件后，引用该照片的备份将无法恢复。',
    es: 'Las fotos se comprimen en el dispositivo y se guardan en el navegador y en las copias de seguridad. Al guardar manual o automáticamente en Drive, se suben como archivos independientes. Al quitarlas del diario pueden quedar en copias anteriores, versiones locales y Drive. Si borras una foto de Drive, no podrás restaurar las copias que la usen.',
  },
  device: {
    en: 'Data on your device',
    ja: '端末に保存する情報',
    'zh-Hans': '保存在设备上的信息',
    es: 'Datos en tu dispositivo',
  },
  deviceInfo: {
    en: 'Dangalpi works without an account. This browser stores originals, progress, annotations, logs, notes and settings. Deleting them or clearing site data removes them. Back up important patterns first. You manage and delete your own exported files.',
    ja: 'アカウントは不要です。原本、進捗、書き込み、作業ログ、メモ、設定はこのブラウザに保存します。削除やサイトデータの消去で失われるため、先にバックアップしてください。書き出したファイルはご自身で保管・削除します。',
    'zh-Hans':
      '无需账号即可使用。原件、进度、批注、日志、笔记和设置保存在此浏览器。删除或清除网站数据会使这些信息丢失，请先备份重要图解。导出的文件由你自行保存和删除。',
    es: 'Puedes usar Dangalpi sin cuenta. Este navegador guarda originales, progreso, anotaciones, registros, notas y ajustes. Si los eliminas o borras los datos del sitio, se perderán. Haz una copia antes. Tú conservas y eliminas los archivos exportados.',
  },
  drive: {
    en: 'When you connect Google Drive',
    ja: 'Google Drive に接続する場合',
    'zh-Hans': '连接 Google Drive 时',
    es: 'Al conectar Google Drive',
  },
  permission: {
    en: 'Opening the connection screen or preparing a remembered reconnection loads Google sign-in components. Your email identifies the account on screen and stays in tab memory. The drive.file permission lets Dangalpi find its folders and files and save or restore selected patterns and display preferences. The temporary token stays in memory by default. If you enable “Stay connected on reload” on a personal device, the browser stores your choice and an encryption key. This tab stores the encrypted token in session storage. On reload, Dangalpi checks access and the folder before resuming. It clears the saved token when it detects expiry, you turn off this option or you disconnect.',
    ja: '接続画面を開いたときや再接続の準備時に Google のログイン機能を読み込みます。メールアドレスはアカウント表示用にタブのメモリだけに保持します。drive.file 権限はアプリが作成したフォルダとファイルの確認、選んだパターンと表示設定の保存・復元に使います。一時トークンは通常メモリにのみ保持します。個人の端末で「再読み込み後も接続を維持」をオンにすると、ブラウザに設定と暗号鍵、このタブのセッションストレージに暗号化したトークンを保存します。再読み込み時に権限とフォルダを確認します。期限切れの検出、設定のオフ、接続解除時に保存したトークンを削除します。',
    'zh-Hans':
      '打开连接页面或准备重新连接时会加载 Google 登录组件。邮箱仅用于显示账号，只保留在当前标签页内存中。drive.file 权限用于查找应用创建的文件夹和文件，保存和恢复所选图解及显示设置。临时令牌默认仅保存在内存中。在个人设备开启“刷新后保持连接”后，浏览器会保存该选项及密钥，当前标签页的会话存储会保存加密令牌。刷新时会核对权限及文件夹。发现令牌过期、关闭该选项或断开连接时会清除保存的令牌。',
    es: 'Al abrir la pantalla de conexión o preparar una reconexión se cargan los componentes de Google. El correo identifica la cuenta en pantalla y solo queda en la memoria de la pestaña. El permiso drive.file permite localizar las carpetas y archivos de la aplicación y guardar o restaurar patrones y ajustes de pantalla. El token temporal solo se mantiene en memoria por defecto. Si activas «Mantener la conexión al recargar» en tu dispositivo personal, el navegador guarda la preferencia y una clave de cifrado. El token cifrado queda en el almacenamiento de sesión de esta pestaña. Al recargar se comprueban el acceso y la carpeta. El token guardado se elimina al detectar que ha caducado, al desactivar la opción o al desconectar.',
  },
  kitSync: {
    en: 'Your kit is stored in your browser by default. Only when you enable kit sync does your browser send yarn, needles, notes, purchase details, yarn photos and identifiers for changes and deletions directly to the selected private Drive folder. Photos are separate files. Existing files may remain after you delete an item or disconnect. Kit backups include purchase details and photos.',
    ja: '道具箱は初期状態ではブラウザに保存されます。道具箱の同期を有効にした場合のみ、糸・針の一覧、メモ、購入情報、糸の写真、変更や削除を識別する情報がブラウザから選択した非公開の Drive フォルダに直接送られます。写真は別ファイルです。項目の削除後や接続解除後もファイルが残ることがあります。道具箱のバックアップにも購入情報と写真が含まれます。',
    'zh-Hans':
      '工具箱默认保存在浏览器中。仅在开启工具箱同步后，浏览器才会将毛线、针、备注、购买信息、毛线照片及用于识别更改和删除的标识符直接发送至所选的私人云端硬盘文件夹。照片单独保存。删除条目或断开连接后，文件可能仍然保留。工具箱备份也包含购买信息和照片。',
    es: 'Por defecto, el costurero se guarda en el navegador. Solo al activar su sincronización se envían hilos, agujas, notas, compras, fotos de hilos e identificadores de cambios y eliminaciones directamente a la carpeta privada elegida de Drive. Las fotos se guardan por separado. Los archivos pueden permanecer tras eliminar artículos o desconectar la cuenta. Las copias del costurero también incluyen compras y fotos.',
  },
  longSession: {
    en: 'If you choose to stay connected for 30 days, the Dangalpi authentication service exchanges a Google code and stores an encrypted refresh token in Google Cloud. Your browser holds a session cookie. Turning off this option deletes the session. Expired sessions cannot be used and are queued for automatic deletion. Patterns and progress never pass through this service. Continuing a Drive project enables autosave across devices. Up to eight recent versions are stored locally for recovery.',
    ja: '30日間の接続維持を選択すると、認証サーバーが Google の認証コードを交換し、暗号化した更新トークンを Google Cloud に保存します。ブラウザにはセッション Cookie を保存します。オフにするとセッションを削除します。期限切れのセッションは無効になり、自動削除されます。図案や進捗はこのサーバーを経由しません。続きを編むと自動保存と同期が有効になり、復元用の履歴を端末に最大8件残します。',
    'zh-Hans':
      '选择保持连接 30 天时，认证服务器会用 Google 授权码换取刷新令牌，加密后保存在 Google Cloud 中。浏览器保存会话 Cookie。关闭该选项即删除会话。过期会话无法使用，稍后自动删除。图解和进度不经过该服务器。继续编织会开启此项目的跨设备自动保存，并在本机保留最多 8 个历史版本。',
    es: 'Si eliges mantener la conexión durante 30 días, el servidor canjea el código de Google y guarda el token de actualización cifrado en Google Cloud. El navegador guarda una cookie de sesión. Desactivar la opción elimina la sesión. Las sesiones caducadas quedan inactivas hasta su eliminación automática. Los patrones y avances no pasan por este servidor. Continuar un proyecto activa el guardado automático entre dispositivos y conserva hasta ocho versiones locales.',
  },
  autosave: {
    en: '[Autosave and display sync are off by default.] Manual saving or enabling autosave sends the original and project details (notes, annotations, row counts and log) directly from your browser to Google Drive. Autosave updates that pattern’s automatic copy from this browser and leaves manual copies intact.',
    ja: '[自動保存と表示設定の同期は初期状態ではオフです。] 手動で保存するか自動保存を有効にすると、原本とメモ、書き込み、段数、作業ログなどをブラウザから Google Drive に直接送信します。自動保存はこのブラウザの自動保存分を更新し、手動保存したコピーは残します。',
    'zh-Hans':
      '[自动保存与显示设置同步默认关闭。] 手动保存或开启自动保存时，浏览器会将原件和笔记、批注、行数、日志等直接发送至 Google Drive。自动保存仅更新此浏览器中该图解的自动副本，保留手动副本。',
    es: '[El guardado automático y la sincronización de pantalla están desactivados por defecto.] Al guardar o activar el guardado automático, el navegador envía el original y los datos del proyecto (notas, anotaciones, vueltas y diario) directamente a Google Drive. Solo se actualiza la copia automática del patrón de este navegador. Las copias manuales se conservan.',
  },
  sync: {
    en: 'Display sync stores the font, panel side and row confirmation setting in app-specific properties on the selected Drive folder and retrieves them on other devices. The browser saves the last folder ID, choices per folder, pattern IDs, change hashes and pending settings. Enabled features resume when you reconnect the same folder. Turn off their switches to stop automatic transfers.',
    ja: '表示設定の同期では、フォント、パネルの位置、段完了の確認方法を選択した Drive フォルダのアプリ専用プロパティに保存し、他の端末で取得します。ブラウザには直近のフォルダ ID、フォルダごとの選択、作品 ID、変更検出用ハッシュ、送信待ちの設定を保存します。同じフォルダに再接続すると有効な機能が再開します。止めるには各スイッチをオフにします。',
    'zh-Hans':
      '显示同步将字体、面板位置和行完成确认方式存入所选 Drive 文件夹的应用专用属性，供其他设备读取。浏览器保存最近的文件夹 ID、各文件夹选择、图解 ID、检测变更的哈希值与待发送设置。重新连接同一文件夹后会恢复已启用的功能。关闭对应开关即可停止自动传输。',
    es: 'La sincronización guarda la fuente, la posición del panel y la confirmación de vuelta en propiedades de la aplicación en la carpeta elegida de Drive y las recupera en otros dispositivos. El navegador almacena el ID de la última carpeta, las opciones por carpeta, los ID de patrones, los hashes de cambios y los ajustes pendientes. Al reconectar la misma carpeta se reanudan las funciones activadas. Desactívalas para detener los envíos automáticos.',
  },
  use: {
    en: 'Restored copies stay on your device. Dangalpi does not collect them on an operator server or use Google user data for advertising, sale or AI training, or share it with other services.',
    ja: '復元したコピーは端末に保存します。運営サーバーで別途収集せず、Google ユーザーデータを広告、販売、AI 学習に利用したり、他のサービスに提供したりしません。',
    'zh-Hans':
      '恢复的副本保存在设备上。运营方不会另行在服务器收集副本，也不会将 Google 用户数据用于广告、销售、AI 训练或提供给其他服务。',
    es: 'Las copias restauradas se guardan en el dispositivo. Dangalpi no las recopila en un servidor propio ni utiliza datos de usuarios de Google para publicidad, venta o entrenamiento de IA, ni los comparte con otros servicios.',
  },
  remove: {
    en: 'Disconnecting and deleting',
    ja: '接続解除と削除',
    'zh-Hans': '断开连接与删除',
    es: 'Desconexión y eliminación',
  },
  removeInfo: {
    en: 'Disconnect in the connection screen or revoke access in [Google Account connections]. Saved files remain. Delete Drive copies in My Drive and local copies in Manage pattern. Several records can share one original.',
    ja: '接続画面で解除するか、[Google アカウントの接続管理]から権限を取り消せます。ファイルは残ります。Drive のコピーはマイドライブ、端末のコピーはパターン管理で削除してください。複数の記録が同じ原本を使用する場合があります。',
    'zh-Hans':
      '可在连接页面断开或在 [Google 账号关联管理] 中撤销权限。文件仍会保留。请在云端硬盘中删除云端副本，在图解管理中删除本机副本。多个记录可能共用一份原件。',
    es: 'Desconecta en la pantalla de conexión o revoca el acceso en las [conexiones de tu cuenta de Google]. Los archivos permanecen. Elimina las copias de Drive en Mi unidad y las locales en Gestionar patrón. Varios registros pueden compartir un original.',
  },
  feedbackInfo: {
    en: 'When you send feedback, Web3Forms delivers the category, message and optional reply email to the Dangalpi developer for review and response. Pattern files, work logs and Google account details are not attached automatically. Please leave out pattern text and sensitive information.',
    ja: '送信すると、選択した種類、内容、任意の返信先メールアドレスがWeb3Formsを通じて開発者に届き、確認と返信に使われます。編み図ファイル、作業記録、Googleアカウント情報は自動添付されません。編み図の原文や機密情報は入力しないでください。',
    'zh-Hans':
      '提交后，Web3Forms 会将反馈类型、内容及选填的回复邮箱发送给开发者，以便查看和回复。图解文件、编织记录和 Google 账号信息不会自动附加。请勿填写图解原文或敏感信息。',
    es: 'Cuando envías comentarios, Web3Forms entrega la categoría, el mensaje y el correo opcional al equipo de Dangalpi para su revisión y respuesta. No se adjuntan automáticamente archivos de patrones, registros de trabajo ni datos de Google. Evita incluir texto de patrones o datos sensibles.',
  },
  feedbackStorage: {
    en: 'Web3Forms stores new submissions for up to 30 days. Notification emails do not show your IP address and are stored separately by the developer. Web3Forms may send IP and email addresses to spam filtering services. See the [Web3Forms privacy policy].',
    ja: 'Web3Formsは新しく届いたご意見を最長30日間保管します。開発者が受け取る通知メールにはIPアドレスは表示されず、メールは別途保管されます。Web3Formsは迷惑メール対策のため、IPアドレスやメールアドレスをスパム対策サービスに送信することがあります。詳細は[Web3Formsのプライバシーポリシー]をご覧ください。',
    'zh-Hans':
      'Web3Forms 最多保留新提交的反馈 30 天。开发者收到的通知邮件不显示你的 IP 地址，邮件单独保存。Web3Forms 可能会将 IP 地址和邮箱地址发送给垃圾邮件过滤服务。请参阅 [Web3Forms 隐私政策]。',
    es: 'Web3Forms guarda los nuevos envíos hasta 30 días. Los avisos por correo no muestran tu dirección IP y el equipo de Dangalpi los guarda por separado. Web3Forms puede enviar direcciones IP y de correo a servicios de filtrado de spam. Consulta la [política de privacidad de Web3Forms].',
  },
  visitData: {
    en: 'When a page opens, Dangalpi sends GoatCounter the public page path, screen size and the domain of recognized referring sites when available. We use aggregate counts by country, browser and operating system to understand site usage. We never send patterns, file names, notes, work logs or account information to GoatCounter.',
    ja: 'サイトの利用状況を把握するため、ページを開くと公開ページのパス、画面サイズ、判別できた主な参照元のドメインをGoatCounterに送信します。国、ブラウザ、OSごとに集計します。編み図、ファイル名、メモ、作業記録、アカウント情報は送信しません。',
    'zh-Hans':
      '为了解网站使用情况，Dangalpi 会在打开页面时向 GoatCounter 发送公开页面路径、屏幕尺寸和可识别的主要来源网站域名。我们按国家、浏览器和操作系统汇总统计，不会发送图解、文件名、笔记、编织记录或账号信息。',
    es: 'Al abrir una página, Dangalpi envía a GoatCounter la ruta pública, el tamaño de pantalla y, si se reconoce, el dominio del sitio de origen. Para conocer el uso del sitio, agrupamos las visitas por país, navegador y sistema operativo. No enviamos patrones, nombres de archivos, notas, registros de trabajo ni datos de la cuenta.',
  },
  usageData: {
    en: 'In the reader, we send GoatCounter fixed labels for cumulative visible-tab time thresholds and actions such as adding a pattern, completing a row, adding a note, saving a recap or connecting Drive. We do not send exact durations, row numbers or user identifiers.',
    ja: 'リーダーではタブの表示時間が一定の長さに達したときや、編み図の追加、段の完了、メモの追加、まとめの保存、Drive 連携などの際に、決まった項目名だけを GoatCounter に送ります。正確な滞在時間、段番号、ユーザー識別子は送りません。',
    'zh-Hans':
      '在阅读器中，标签页累计可见时长达到指定阈值，或添加图解、完成一行、添加笔记、保存总结、连接 Drive 时，我们只向 GoatCounter 发送固定的事件名称。不会发送精确时长、行号或用户标识符。',
    es: 'En el lector enviamos a GoatCounter etiquetas fijas al alcanzar ciertos tiempos acumulados con la pestaña visible o al añadir un patrón, terminar una vuelta, añadir una nota, guardar un resumen o conectar Drive. No enviamos duraciones exactas, números de vuelta ni identificadores de usuario.',
  },
  chartFeedbackData: {
    en: 'If you answer the chart alignment question, only the chosen option is sent to GoatCounter. Skipping or dismissing it sends no response. This browser remembers only that the question was shown for that chart.',
    ja: '編み図の段のずれに関する質問に答えると、選んだ項目名だけを GoatCounter に送信します。回答せずに閉じたり、そのままにしたりした場合は回答を送信しません。同じ編み図で再度質問しないよう、このブラウザには質問を表示したことだけを記録します。',
    'zh-Hans':
      '回答图解对齐问题时，仅将所选项的名称发送给 GoatCounter。跳过或关闭问题时不会发送回答。为避免对同一张图解重复提问，此浏览器只记录问题是否已显示。',
    es: 'Si respondes a la pregunta sobre la alineación del gráfico, solo enviamos la opción elegida a GoatCounter. Si la ignoras o la cierras, no se envía ninguna respuesta. El navegador solo recuerda que ya viste la pregunta para ese gráfico.',
  },
  visitPrivacy: {
    en: 'GoatCounter distinguishes repeat visits without cookies by processing IP addresses and browser details in memory for up to 8 hours. Individual pageviews are not stored. We skip counting when your browser signals DNT or GPC. [GoatCounter privacy policy]',
    ja: 'GoatCounterはCookieを使わず、IPアドレスとブラウザ情報を最大8時間メモリ上で処理し、重複したアクセスを判別します。個別の閲覧履歴は保存しません。ブラウザがDNTまたはGPCを送信した場合は集計しません。[GoatCounterのプライバシーポリシー]',
    'zh-Hans':
      'GoatCounter 不使用 Cookie，通过在内存中处理 IP 地址和浏览器信息来识别重复访问，最长保留 8 小时。我们不保存单次访问记录。浏览器发出 DNT 或 GPC 信号时不参与统计。[GoatCounter 隐私政策]',
    es: 'GoatCounter distingue visitas repetidas sin cookies. Para ello procesa la dirección IP y los datos del navegador en memoria durante un máximo de 8 horas. No guardamos visitas individuales. Si el navegador envía la señal DNT o GPC, omitimos el recuento. [Política de privacidad de GoatCounter]',
  },
  services: {
    en: 'External services and contact',
    ja: '外部サービスとお問い合わせ',
    'zh-Hans': '外部服务和联系方式',
    es: 'Servicios externos y contacto',
  },
  policies: {
    en: 'Hosted by [GitHub Pages]. [Google’s privacy policy] applies when connecting Google. Information obtained through Google APIs is subject to the Limited Use requirements of the [Google API Services User Data Policy].',
    ja: '当サイトは [GitHub Pages] を利用し、Google 連携時は [Google のプライバシーポリシー] が適用されます。Google API で得た情報には [Google API サービスのユーザーデータポリシー] の限定使用要件が適用されます。',
    'zh-Hans':
      '本站由 [GitHub Pages] 托管。连接 Google 时适用 [Google 隐私政策]。通过 Google API 获得的信息遵循 [Google API 服务用户数据政策] 的有限使用要求。',
    es: 'Sitio alojado en [GitHub Pages]. Al conectar Google se aplica la [política de privacidad de Google]. Los datos obtenidos mediante las API de Google cumplen los requisitos de uso limitado de la [política de datos de usuario de los servicios de las API de Google].',
  },
  contact: {
    en: 'Use the [Dangalpi issue tracker] for questions. Never post personal details or pattern files on this public forum.',
    ja: 'お問い合わせは [Dangalpi の掲示板] へ。公開されるため、個人情報やパターンのファイルは投稿しないでください。',
    'zh-Hans': '请通过 [Dangalpi 问题区] 联系我们。请勿在公开页面发布个人信息或图解文件。',
    es: 'Escríbenos en el [foro de Dangalpi]. Evita publicar datos personales o archivos de patrones en este espacio público.',
  },
}
const lang = language()
if (lang !== 'ko' && !document.documentElement.hasAttribute('data-guide')) {
  document.documentElement.lang = lang
  document.querySelectorAll<HTMLElement>('[data-copy]').forEach((el) => {
    const id = el.dataset.copy!
    const value = copy[id]?.[lang] ?? tr(id)
    const inline = Array.from(el.querySelectorAll('a,strong'))
    const chunks = value.split(/\[([^\]]+)\]/)
    if (chunks.length !== inline.length * 2 + 1) return
    el.replaceChildren(
      ...chunks.map((chunk, i) => {
        if (i % 2 === 0) return chunk
        const item = inline[(i - 1) / 2]
        item.textContent = chunk
        return item
      }),
    )
  })
  document.title = document.querySelector('h1')!.textContent + ' · ' + tr('단갈피')
}

const choice = document.querySelector<HTMLInputElement>('#statsChoice')
if (choice) {
  const hint = document.getElementById('statsHint')!
  const refresh = () => {
    choice.checked = statsEnabled()
    choice.disabled = privacySignal()
    hint.textContent = tr(
      choice.disabled
        ? '브라우저의 추적 방지 설정에 따라 통계를 보내지 않아요.'
        : '이 브라우저에서 통계를 보내지 않으려면 체크를 해제하세요. 작업 타이머와 결산은 계속 사용할 수 있어요.',
    )
  }
  choice.addEventListener('change', () => {
    if (!setStatsEnabled(choice.checked)) {
      refresh()
      hint.textContent = tr('설정을 저장하지 못했어요. 브라우저의 사이트 데이터 저장 권한을 확인하세요.')
    }
  })
  subscribeStats(refresh)
  refresh()
  choice.closest<HTMLElement>('.statsChoice')!.hidden = false
}
