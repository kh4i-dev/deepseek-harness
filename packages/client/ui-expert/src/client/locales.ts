/** Locale-owned copy the expert surfaces share; each registrant's own text arrives from the Host. */
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

/** Dictionary namespace of the shared expert copy. */
export const NS = 'expert'

/** Chinese dictionary and key source. */
export const zh = {
  'action.select': '选择',
  'action.connect': '连接',
  'action.install': '安装',
  'skill.tags': '技能',
  'followers': '关注者',
  'card.title': '专家卡片',
  'list.empty': '暂无专家',
  'error.load': '加载失败，请重试',
  'close': '关闭',
}

/** Every key the shared expert surfaces translate. */
export type ExpertKey = keyof typeof zh

/** English dictionary. */
export const en: Record<ExpertKey, string> = {
  'action.select': 'Select',
  'action.connect': 'Connect',
  'action.install': 'Install',
  'skill.tags': 'Skills',
  'followers': 'Followers',
  'card.title': 'Expert Card',
  'list.empty': 'No experts found',
  'error.load': 'Failed to load. Try again.',
  'close': 'Close',
}

/** Japanese dictionary. */
export const ja: Record<ExpertKey, string> = {
  'action.select': '選択',
  'action.connect': '接続',
  'action.install': 'インストール',
  'skill.tags': 'スキル',
  'followers': 'フォロワー',
  'card.title': '専門家カード',
  'list.empty': '専門家が見つかりません',
  'error.load': '読み込みに失敗しました。再試行してください。',
  'close': '閉じる',
}

/** Spanish dictionary. */
export const es: Record<ExpertKey, string> = {
  'action.select': 'Seleccionar',
  'action.connect': 'Conectar',
  'action.install': 'Instalar',
  'skill.tags': 'Habilidades',
  'followers': 'Seguidores',
  'card.title': 'Tarjeta de experto',
  'list.empty': 'No se encontraron expertos',
  'error.load': 'Error al cargar. Inténtelo de nuevo.',
  'close': 'Cerrar',
}

/** French dictionary. */
export const fr: Record<ExpertKey, string> = {
  'action.select': 'Sélectionner',
  'action.connect': 'Connecter',
  'action.install': 'Installer',
  'skill.tags': 'Compétences',
  'followers': 'Abonnés',
  'card.title': 'Carte d\'expert',
  'list.empty': 'Aucun expert trouvé',
  'error.load': 'Échec du chargement. Réessayez.',
  'close': 'Fermer',
}

/** German dictionary. */
export const de: Record<ExpertKey, string> = {
  'action.select': 'Auswählen',
  'action.connect': 'Verbinden',
  'action.install': 'Installieren',
  'skill.tags': 'Fähigkeiten',
  'followers': 'Follower',
  'card.title': 'Expertenkarte',
  'list.empty': 'Keine Experten gefunden',
  'error.load': 'Fehler beim Laden. Wiederholen Sie es.',
  'close': 'Schließen',
}

/** Russian dictionary. */
export const ru: Record<ExpertKey, string> = {
  'action.select': 'Выбрать',
  'action.connect': 'Подключить',
  'action.install': 'Установить',
  'skill.tags': 'Навыки',
  'followers': 'Подписчики',
  'card.title': 'Карточка эксперта',
  'list.empty': 'Эксперты не найдены',
  'error.load': 'Ошибка загрузки. Попробуйте снова.',
  'close': 'Закрыть',
}

/** Portuguese dictionary. */
export const pt: Record<ExpertKey, string> = {
  'action.select': 'Selecionar',
  'action.connect': 'Conectar',
  'action.install': 'Instalar',
  'skill.tags': 'Habilidades',
  'followers': 'Seguidores',
  'card.title': 'Cartão de especialista',
  'list.empty': 'Nenhum especialista encontrado',
  'error.load': 'Falha ao carregar. Tente novamente.',
  'close': 'Fechar',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    expert: ExpertKey
  }
}
