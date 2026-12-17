/**
 * Expert card surfaces: show one expert or all experts. Each reads this browser's state
 * and calls the injected callbacks to select or connect experts.
 */
import { useCallback } from 'react'
import { Button, Pill, Tag, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsRuntime, Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './ExpertCard.module.css'
import type { ExpertKey } from './locales.ts'
import type { ExpertCardFace, ExpertCardFactoryInput, ExpertSummary } from './types.ts'

type FaceProps = InjectFace<ExpertCardFace> & { t: Translate<ExpertKey> }

/** One expert card, matching Workbuddy AI's expert card design. */
export function ExpertCard(props: FaceProps & ExpertCardFactoryInput & { expert: ExpertSummary }): ReactNode {
  const { expert, resolveText, t, selectExpert } = props
  const handleSelect = useCallback(() => { selectExpert(expert.key) }, [selectExpert, expert.key])

  if (props.presentation === 'badge') {
    const hasAvatar = expert.avatar !== undefined
    return (
      <span className={css.badge} data-expert={expert.key}>
        {hasAvatar ? <img src={expert.avatar} alt="" className={css.avatarImage} /> : <StateDot state="idle" />}
        <span className={css.badgeName}>{resolveText(expert.displayName)}</span>
        <Tag tone="outline">{expert.skills.length > 0 ? resolveText(expert.skills[0]) : ''}</Tag>
      </span>
    )
  }

  return (
    <article className={css.card} data-expert={expert.key}>
      <div className={css.avatar}>
        {expert.avatar === undefined ? <StateDot state="idle" /> : <img src={expert.avatar} alt="" className={css.avatarImage} />}
      </div>
      <h3 className={css.name}>{resolveText(expert.displayName)}</h3>
      <p className={css.description}>{resolveText(expert.description)}</p>
      <div className={css.chips}>
        {expert.skills.map(skill => (
          <Pill key={skill} active={false} onClick={() => {}}>{resolveText({ en: skill, zh: skill } as any)}</Pill>
        ))}
      </div>
      <div className={css.meta}>
        <span className={css.count}>{expert.followerCount} {t('followers')}</span>
      </div>
      <Button variant="outline" size="sm" onClick={handleSelect}>{t('action.select')}</Button>
    </article>
  )
}

/** Expert list entry: shows all experts in a grid layout. */
export function ExpertList(props: FaceProps): ReactNode {
  const { useExperts, resolveText, t } = props
  const state = useExperts(state => state)
  if (state.loading) {
    return <div className={css.loading}>{t('error.load')}</div>
  }
  if (state.experts.size === 0) {
    return <div className={css.empty}>{t('list.empty')}</div>
  }
  return (
    <div className={css.grid}>
      {[...state.experts.values()].map(expert => (
        <ExpertCard
          key={expert.key}
          expert={expert}
          presentation="card"
          useExperts={useExperts}
          resolveText={resolveText}
          selectExpert={selectExpert}
          t={t}
        />
      ))}
    </div>
  )
}

/** The `expert.card` Factory: one expert by key for surfaces outside the expert list page. */
export function ExpertCardFactory(props: FaceProps & ExpertCardFactoryInput): ReactNode {
  const { useExperts, selectExpert } = props
  const state = useExperts(state => state.experts.get(props.name))
  if (state === undefined) return null
  return (
    <ExpertCard
      expert={state}
      presentation={props.presentation}
      useExperts={props.useExperts}
      resolveText={props.resolveText}
      selectExpert={selectExpert}
      t={props.t}
    />
  )
}

/** The `expert.list` entry: shows all experts on the page. */
export function ExpertListEntry(props: FaceProps): ReactNode {
  return <ExpertList {...props} />
}
